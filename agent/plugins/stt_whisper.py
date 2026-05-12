"""Whisper STT plugin (faster-whisper).

This STT is designed to be used inside a LiveKit AgentSession that has
Silero VAD configured — the framework gates inbound audio down to speech
segments, so we run Whisper only on those segments. We do NOT enable
faster-whisper's internal `vad_filter` here to avoid double-VAD.

GPU NOTE — WHISPER_DEVICE=cuda requires the torch CUDA pre-init at the
top of agent.py. faster-whisper runs on ctranslate2, which bundles its
own (older) cuDNN DLL. If ctranslate2 wins the Windows DLL load race,
torch later calls `cudnnGetLibConfig` against that older DLL and crashes
mid-utterance with "Error code 127". The agent.py header imports torch
first and forces a CUDA tensor allocation, which makes torch's newer
cuDNN bind before ctranslate2 has a chance to load. If you remove that
pre-init, you must drop WHISPER_DEVICE back to cpu or expect crashes.
The CUDA-availability fallback in _ensure_loaded() also drops to cpu/int8
silently when CUDA is unreachable, but it does NOT detect the cuDNN
version conflict — only a missing/disabled GPU.
"""
from __future__ import annotations

import asyncio
import logging
import os
from dataclasses import dataclass
from typing import Any

import numpy as np
from faster_whisper import WhisperModel
from livekit.agents import stt, utils

log = logging.getLogger("plugins.whisper")

_TARGET_SR = 16_000  # faster-whisper input sample rate


@dataclass(frozen=True)
class _WhisperOptions:
    model: str
    device: str
    compute_type: str
    language: str | None
    beam_size: int


class WhisperSTT(stt.STT):
    """faster-whisper STT for the LiveKit agent.

    The session must be VAD-gated for this to be useful — `_recognize_impl`
    is invoked once per detected speech segment, and we transcribe the whole
    buffer in a single pass (no streaming, no interim results).
    """

    def __init__(
        self,
        *,
        model: str | None = None,
        device: str | None = None,
        compute_type: str | None = None,
        language: str | None = None,
        beam_size: int = 5,
    ) -> None:
        super().__init__(
            capabilities=stt.STTCapabilities(streaming=False, interim_results=False),
        )
        env_lang = os.getenv("WHISPER_LANGUAGE", "").strip() or None
        self._opts = _WhisperOptions(
            model=model or os.getenv("WHISPER_MODEL", "large-v3"),
            device=device or os.getenv("WHISPER_DEVICE", "cpu"),
            compute_type=compute_type or os.getenv("WHISPER_COMPUTE_TYPE", "int8"),
            language=language if language is not None else env_lang,
            beam_size=beam_size,
        )
        self._model: WhisperModel | None = None
        self._load_lock = asyncio.Lock()

    @property
    def language(self) -> str | None:
        return self._opts.language

    async def _ensure_loaded(self) -> WhisperModel:
        if self._model is not None:
            return self._model
        async with self._load_lock:
            if self._model is None:
                # Same CUDA-availability fallback as OmniVoice: if the user
                # asked for cuda but the GPU isn't actually usable, drop to
                # CPU instead of letting ctranslate2 crash deep in init.
                # `float16` is GPU-only; on CPU we use `int8` which is the
                # standard fast quantized mode for faster-whisper.
                device = self._opts.device
                compute_type = self._opts.compute_type
                if device.startswith("cuda"):
                    import torch
                    if not torch.cuda.is_available():
                        log.warning(
                            "Whisper requested device=%s but CUDA is unavailable — falling back to cpu/int8",
                            device,
                        )
                        device = "cpu"
                        if compute_type == "float16":
                            compute_type = "int8"
                log.info(
                    "Loading Whisper model=%s device=%s compute_type=%s",
                    self._opts.model,
                    device,
                    compute_type,
                )
                self._model = await asyncio.to_thread(
                    WhisperModel,
                    self._opts.model,
                    device=device,
                    compute_type=compute_type,
                )
                log.info("Whisper ready")
        return self._model

    async def _recognize_impl(
        self,
        buffer: utils.AudioBuffer,
        *,
        language: str | None = None,
        conn_options: Any = None,
    ) -> stt.SpeechEvent:
        model = await self._ensure_loaded()
        frame = utils.merge_frames(buffer) if isinstance(buffer, list) else buffer

        pcm_i16 = np.frombuffer(frame.data, dtype=np.int16)
        if frame.num_channels > 1:
            pcm_i16 = pcm_i16.reshape(-1, frame.num_channels).mean(axis=1).astype(np.int16)

        pcm = pcm_i16.astype(np.float32) / 32768.0
        if frame.sample_rate != _TARGET_SR:
            pcm = _linear_resample(pcm, frame.sample_rate, _TARGET_SR)

        if pcm.size == 0:
            return stt.SpeechEvent(
                type=stt.SpeechEventType.FINAL_TRANSCRIPT,
                alternatives=[stt.SpeechData(language=self._opts.language or "en", text="")],
            )

        lang = language or self._opts.language

        def _run() -> tuple[str, str]:
            segments, info = model.transcribe(
                pcm,
                language=lang,
                vad_filter=False,
                beam_size=self._opts.beam_size,
                # Each utterance is independent (VAD-gated), so feeding the
                # previous segment's text back as context just wastes compute.
                condition_on_previous_text=False,
            )
            text = "".join(s.text for s in segments).strip()
            return text, info.language

        text, detected_lang = await asyncio.to_thread(_run)
        log.debug("transcribed lang=%s len=%d text=%r", detected_lang, len(text), text)

        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language=detected_lang, text=text)],
        )


def _linear_resample(pcm: np.ndarray, src_rate: int, dst_rate: int) -> np.ndarray:
    """Linear resample. Cheap and adequate for speech transcription."""
    if src_rate == dst_rate or pcm.size == 0:
        return pcm
    duration_s = pcm.size / src_rate
    target_n = max(1, int(round(duration_s * dst_rate)))
    src_x = np.arange(pcm.size, dtype=np.float64)
    dst_x = np.linspace(0, pcm.size - 1, target_n, dtype=np.float64)
    return np.interp(dst_x, src_x, pcm).astype(np.float32)
