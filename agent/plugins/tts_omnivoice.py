"""TTS plugin: OmniVoice primary, pyttsx3 fallback (CLAUDE.md §6).

Per §6.4 we attempt the real OmniVoice install path first and log the exact
import error if it fails — we do NOT silently default to pyttsx3. The
fallback exists for resilience, not laziness.

Both backends produce 24 kHz mono int16 PCM, so the LiveKit-facing
OmniVoiceTTS wrapper is identical regardless of which is loaded.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import tempfile
import threading
import wave
from typing import Any, AsyncIterator

import numpy as np
from livekit.agents import tts, utils

log = logging.getLogger("plugins.tts")

_TARGET_SR = 24_000
_NUM_CHANNELS = 1
_FRAME_SAMPLES = 4_800  # 200 ms @ 24 kHz — small enough for low latency

# Surfaced to the frontend via the meta packet (§5.3) and /api/health (§7.1).
TTS_BACKEND: str = "unknown"


# ── Voice preset registry ────────────────────────────────────────────────
# OmniVoice has no built-in named speakers; voice is selected via either
# `instruct=` (voice-design mode) or `ref_audio=`/`ref_text=` (voice-clone
# mode). The instruct string is NOT free-form — only this fixed vocabulary
# is honored, anything else is silently ignored:
#
#   accents : american, australian, british, canadian, chinese, indian,
#             japanese, korean, portuguese, russian   (no thai accent)
#   age     : child, teenager, young adult, middle-aged, elderly
#   gender  : female, male
#   pitch   : very low, low, moderate, high, very high
#   misc    : whisper
#
# Thai presets therefore only carry gender + age; Thai pronunciation is
# driven by `language="th"` on `generate()`, not by the instruct string.
_PRESETS: dict[str, dict[str, str]] = {
    "taco": {
        "instruct": "male, young adult, american accent",
        "language": "en",
    },
    "aria": {
        "instruct": "female, young adult, american accent",
        "language": "en",
    },
    "brit": {
        "instruct": "male, middle-aged, british accent",
        "language": "en",
    },
    "taco_th": {
        "instruct": "male, young adult",
        "language": "th",
    },
    "aria_th": {
        "instruct": "female, young adult",
        "language": "th",
    },
}

# Thai script Unicode block (U+0E00..U+0E7F). A single Thai char in the text
# is enough to flip the whole utterance to the Thai preset — the system
# prompt forces the LLM to keep one language per reply, so a per-utterance
# switch is sufficient.
_THAI_RE = re.compile(r"[฀-๿]")


def _detect_language(text: str) -> str:
    return "th" if _THAI_RE.search(text) else "en"


# ── cuDNN/CUDA fault detection (§6.2 mid-session downgrade) ──────────────
# torch ships its own cuDNN inside the wheel, but on Windows the runtime
# can still hit "Could not load symbol cudnnGetLibConfig. Error code 127"
# when another lib in the process (typically ctranslate2 from faster-whisper)
# loads an older cuDNN first and torch binds against the stale copy. The
# init-time fallback only handles "no GPU"; this catches "GPU exists but
# its toolchain is broken" so we can downgrade *after* synthesis fails
# instead of bricking every utterance for the rest of the session.
_CUDNN_ERROR_PATTERNS = (
    "cudnn",                # any cuDNN status / symbol name
    "could not load symbol",  # the exact failure we observed on Windows
    "cublas",               # cuBLAS faults indicate the same broken toolchain
    "cuda error",           # generic CUDA runtime failures
)


def _is_cuda_toolchain_error(exc: BaseException) -> bool:
    msg = repr(exc).lower()
    return any(p in msg for p in _CUDNN_ERROR_PATTERNS)

# ── §6.2: try the real OmniVoice install path first ──────────────────────
try:
    from omnivoice import OmniVoice  # type: ignore[import-not-found]
    _omnivoice_available = True
    TTS_BACKEND = "omnivoice"
    log.info("✓ OmniVoice loaded successfully")
except Exception as e:  # noqa: BLE001 — broad catch is intentional, we log details
    _omnivoice_available = False
    TTS_BACKEND = "pyttsx3"
    log.warning("⚠ OmniVoice unavailable (%s) — falling back to pyttsx3", e)


# ── Backend interface (unified 24 kHz int16 PCM byte stream) ─────────────

class _Backend:
    async def synthesize(
        self,
        text: str,
        *,
        instruct: str | None = None,
        language: str | None = None,
    ) -> AsyncIterator[bytes]:
        raise NotImplementedError
        if False:  # pragma: no cover — make this a generator for type-checking
            yield b""


class _OmniVoiceBackend(_Backend):
    """OmniVoice 0.1.5 — a transformers PreTrainedModel.

    Loaded via `OmniVoice.from_pretrained(model_id).to(device).eval()`.
    Speech is produced by `model.generate(text, num_step=..., language=...)`
    which returns a list of 1-D float numpy arrays at `model.sampling_rate`
    (24 kHz for the default k2-fsa/OmniVoice checkpoint).
    """

    def __init__(
        self,
        *,
        model: str,
        device: str,
        num_step: int,
        speed: float,
    ) -> None:
        # Honor the requested device, but fall back to CPU if CUDA isn't
        # actually available. Without this, torch raises a confusing
        # AssertionError deep in `.to("cuda:0")` on machines without a GPU
        # or when the previous Python process still holds VRAM.
        import torch
        if device.startswith("cuda") and not torch.cuda.is_available():
            log.warning(
                "OmniVoice requested device=%s but CUDA is unavailable — falling back to cpu",
                device,
            )
            device = "cpu"
        log.info("Loading OmniVoice model=%s device=%s", model, device)
        engine = OmniVoice.from_pretrained(model)
        engine = engine.to(device)
        engine.eval()
        # torch.compile() traces the model graph once on first call and emits
        # an optimised kernel — subsequent synthesis runs ~15–25% faster.
        # The first call after startup is slower (compilation overhead); all
        # calls after that benefit. No-op on CPU (torch falls back gracefully).
        try:
            engine = torch.compile(engine)
            log.info("OmniVoice torch.compile() applied")
        except Exception as e:
            log.warning("torch.compile() skipped (%s) — running uncompiled", e)
        self._engine = engine
        self._model_name = model
        self._device = device
        self._num_step = num_step
        self._speed = speed
        self._sample_rate = int(getattr(engine, "sampling_rate", _TARGET_SR))
        # Guards mid-session CPU downgrade so concurrent synthesize() calls
        # don't both reload the model after a cuDNN fault.
        self._device_lock = threading.Lock()
        log.info(
            "OmniVoice ready sample_rate=%d num_step=%d",
            self._sample_rate, num_step,
        )

    def _downgrade_to_cpu(self) -> None:
        """Move the engine to CPU after a cuDNN/CUDA toolchain failure.

        Runs in a worker thread (called via asyncio.to_thread). After this
        returns, ``self._device == "cpu"`` and subsequent generate() calls
        run on CPU. We try ``.to("cpu")`` first since it preserves the
        loaded weights; if that fails too (CUDA state too corrupted), we
        reload the model from scratch on CPU.
        """
        with self._device_lock:
            if self._device == "cpu":
                return  # Another call already downgraded.
            import torch
            try:
                self._engine = self._engine.to("cpu")
                self._engine.eval()
                log.info("OmniVoice moved to cpu via .to('cpu')")
            except Exception:
                log.warning(
                    "OmniVoice .to('cpu') failed — reloading model on cpu", exc_info=True,
                )
                from omnivoice import OmniVoice  # type: ignore[import-not-found]
                engine = OmniVoice.from_pretrained(self._model_name)
                engine = engine.to("cpu")
                engine.eval()
                self._engine = engine
                log.info("OmniVoice reloaded on cpu from %s", self._model_name)
            self._device = "cpu"
            try:
                torch.cuda.empty_cache()
            except Exception:  # noqa: BLE001 — best effort, never fail here
                pass

    async def synthesize(
        self,
        text: str,
        *,
        instruct: str | None = None,
        language: str | None = None,
        speed: float | None = None,
    ) -> AsyncIterator[bytes]:
        effective_speed = speed if speed is not None else self._speed
        log.info(
            "OmniVoice.synthesize() text_len=%d language=%s speed=%.2f instruct=%r preview=%r",
            len(text), language, effective_speed, instruct[:60] if instruct else None, text[:60],
        )

        def _run() -> np.ndarray:
            import torch
            with torch.no_grad():
                audios = self._engine.generate(
                    text=text,
                    language=language,
                    instruct=instruct,
                    num_step=self._num_step,
                    speed=effective_speed,
                )
            arr = np.asarray(audios[0])
            if arr.dtype != np.int16:
                arr = np.clip(arr, -1.0, 1.0)
                arr = (arr * 32767).astype(np.int16)
            if self._sample_rate != _TARGET_SR:
                arr = _resample_int16(arr, self._sample_rate, _TARGET_SR)
            return arr

        try:
            pcm = await asyncio.to_thread(_run)
        except Exception as e:
            # Mid-session CPU downgrade: if the GPU path blows up with a
            # cuDNN/CUDA toolchain error (e.g. "Could not load symbol
            # cudnnGetLibConfig"), move the engine to CPU and retry once.
            # Without this, every subsequent utterance would hit the same
            # error since the engine state is sticky for the session.
            if self._device.startswith("cuda") and _is_cuda_toolchain_error(e):
                log.warning(
                    "OmniVoice CUDA toolchain failure on %s (%s) — "
                    "downgrading to cpu for the rest of the session",
                    self._device, e,
                )
                await asyncio.to_thread(self._downgrade_to_cpu)
                try:
                    pcm = await asyncio.to_thread(_run)
                except Exception:
                    log.exception(
                        "OmniVoice.generate() failed on cpu after GPU downgrade",
                    )
                    raise
            else:
                log.exception("OmniVoice.generate() failed")
                raise
        log.info(
            "OmniVoice produced %d samples (%.2fs) at %dHz",
            pcm.size, pcm.size / _TARGET_SR, _TARGET_SR,
        )
        for start in range(0, pcm.size, _FRAME_SAMPLES):
            chunk = pcm[start : start + _FRAME_SAMPLES]
            if chunk.size:
                yield chunk.tobytes()


class _Pyttsx3Backend(_Backend):
    """pyttsx3 has no streaming API and is not reliably thread-safe across
    repeated init/use, so we init a fresh engine per call. This is slow but
    reliable; pyttsx3 is the resilience fallback, not the hot path.
    """

    async def synthesize(
        self,
        text: str,
        *,
        instruct: str | None = None,
        language: str | None = None,
    ) -> AsyncIterator[bytes]:
        # pyttsx3 has no equivalent for OmniVoice's instruct/language. We
        # accept the kwargs for interface symmetry and just ignore them —
        # this backend is the resilience fallback, not a voice match.
        log.info("pyttsx3.synthesize() text_len=%d preview=%r", len(text), text[:60])
        import pyttsx3

        def _render() -> bytes:
            engine = pyttsx3.init()
            try:
                engine.setProperty("rate", 175)
            except Exception:
                pass

            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
                path = f.name
            try:
                engine.save_to_file(text, path)
                engine.runAndWait()
                with wave.open(path, "rb") as wf:
                    sr = wf.getframerate()
                    nch = wf.getnchannels()
                    sw = wf.getsampwidth()
                    raw = wf.readframes(wf.getnframes())
            finally:
                try:
                    os.unlink(path)
                except OSError:
                    pass

            if sw == 2:
                pcm = np.frombuffer(raw, dtype=np.int16)
            elif sw == 1:
                pcm = (np.frombuffer(raw, dtype=np.uint8).astype(np.int16) - 128) * 256
            else:
                pcm = np.frombuffer(raw, dtype=np.int16)

            if nch > 1:
                pcm = pcm.reshape(-1, nch).mean(axis=1).astype(np.int16)
            if sr != _TARGET_SR:
                pcm = _resample_int16(pcm, sr, _TARGET_SR)
            return pcm.tobytes()

        all_bytes = await asyncio.to_thread(_render)
        bytes_per_frame = _FRAME_SAMPLES * 2
        for start in range(0, len(all_bytes), bytes_per_frame):
            chunk = all_bytes[start : start + bytes_per_frame]
            if chunk:
                yield chunk


# ── LiveKit-facing TTS ───────────────────────────────────────────────────

# Import the framework default at module load so version drift surfaces here
# rather than as a runtime AttributeError mid-pipeline.
try:
    from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS
except ImportError:  # pragma: no cover
    DEFAULT_API_CONNECT_OPTIONS = None  # type: ignore[assignment]


class OmniVoiceTTS(tts.TTS):
    """Primary TTS for the Taco agent (OmniVoice, pyttsx3 if unavailable)."""

    def __init__(
        self,
        *,
        model: str | None = None,
        device: str | None = None,
        num_step: int | None = None,
        speed: float | None = None,
        speaker_en: str | None = None,
        speaker_th: str | None = None,
    ) -> None:
        super().__init__(
            capabilities=tts.TTSCapabilities(streaming=False),
            sample_rate=_TARGET_SR,
            num_channels=_NUM_CHANNELS,
        )
        self._model = model or os.getenv("OMNIVOICE_MODEL", "k2-fsa/OmniVoice")
        self._device = device or os.getenv("OMNIVOICE_DEVICE", "cpu")
        self._num_step = (
            num_step if num_step is not None else int(os.getenv("OMNIVOICE_NUM_STEP", "16"))
        )
        # 1.0 = model default rate (tends to run fast). 0.85 is a good
        # starting point for natural-sounding conversational voice. Tune via
        # OMNIVOICE_SPEED in .env — lower = slower, higher = faster.
        self._speed = (
            speed if speed is not None
            else float(os.getenv("OMNIVOICE_SPEED", "0.85"))
        )
        # Per-language preset names. Detection happens per-utterance in
        # _OmniVoiceChunkedStream._run; these only choose *which* preset is
        # used once the language is known. Unknown names → "auto" (no
        # instruct, no language hint) so a typo never hard-fails synthesis.
        self._speaker_en = (speaker_en or os.getenv("OMNIVOICE_SPEAKER_EN", "taco")).strip()
        self._speaker_th = (speaker_th or os.getenv("OMNIVOICE_SPEAKER_TH", "taco_th")).strip()
        self._backend: _Backend | None = None
        self._load_lock = asyncio.Lock()

    def _resolve_preset(self, text: str) -> tuple[str, str | None, str | None]:
        """Return (preset_name, instruct, language) for *text*.

        Falls back to ("auto", None, detected_lang) when the configured
        speaker name isn't in `_PRESETS`.
        """
        detected = _detect_language(text)
        speaker = self._speaker_th if detected == "th" else self._speaker_en
        preset = _PRESETS.get(speaker)
        if preset is None:
            log.warning(
                "Unknown OmniVoice speaker preset %r for %s text — falling back to auto",
                speaker, detected,
            )
            return "auto", None, detected
        return speaker, preset["instruct"], preset["language"]

    @property
    def backend_name(self) -> str:
        return TTS_BACKEND

    async def _ensure_backend(self) -> _Backend:
        if self._backend is not None:
            return self._backend
        async with self._load_lock:
            if self._backend is None:
                if _omnivoice_available:
                    self._backend = await asyncio.to_thread(
                        _OmniVoiceBackend,
                        model=self._model,
                        device=self._device,
                        num_step=self._num_step,
                        speed=self._speed,
                    )
                else:
                    self._backend = _Pyttsx3Backend()
        return self._backend

    def synthesize(  # type: ignore[override]
        self,
        text: str,
        *,
        conn_options: Any = DEFAULT_API_CONNECT_OPTIONS,
    ) -> "_OmniVoiceChunkedStream":
        return _OmniVoiceChunkedStream(tts=self, input_text=text, conn_options=conn_options)


class _OmniVoiceChunkedStream(tts.ChunkedStream):
    # livekit-agents 1.5.6 routes ChunkedStream output through an AudioEmitter
    # that the framework constructs and passes into _run(). Pushing frames to
    # `self._event_ch` directly (the pre-1.5 API) leaves the emitter empty,
    # which trips `pushed_duration() <= 0.0` in tts.py:_main_task and raises
    # APIError("no audio frames were pushed for text: ...") for every utterance.
    async def _run(self, output_emitter: tts.AudioEmitter) -> None:
        owner: OmniVoiceTTS = self._tts  # type: ignore[assignment]
        backend = await owner._ensure_backend()

        request_id = getattr(self, "_request_id", None) or utils.shortuuid()
        preset_name, instruct, language = owner._resolve_preset(self._input_text)
        log.info(
            "TTS using preset=%s for %s text",
            preset_name,
            "Thai" if language == "th" else "English",
        )
        log.info(
            "TTS _run start backend=%s request_id=%s text_len=%d",
            TTS_BACKEND, request_id, len(self._input_text),
        )

        output_emitter.initialize(
            request_id=request_id,
            sample_rate=_TARGET_SR,
            num_channels=_NUM_CHANNELS,
            mime_type="audio/pcm",
        )

        frame_count = 0
        total_bytes = 0
        try:
            async for pcm_bytes in backend.synthesize(
                self._input_text, instruct=instruct, language=language,
            ):
                if not pcm_bytes:
                    continue
                output_emitter.push(pcm_bytes)
                frame_count += 1
                total_bytes += len(pcm_bytes)
        except Exception:
            log.exception("TTS _run synth iteration failed request_id=%s", request_id)
            raise
        log.info(
            "TTS _run done request_id=%s frames=%d bytes=%d (~%.2fs)",
            request_id, frame_count, total_bytes,
            total_bytes / 2 / _TARGET_SR if total_bytes else 0.0,
        )


def _resample_int16(pcm: np.ndarray, src: int, dst: int) -> np.ndarray:
    if src == dst or pcm.size == 0:
        return pcm
    duration_s = pcm.size / src
    n = max(1, int(round(duration_s * dst)))
    src_x = np.arange(pcm.size, dtype=np.float64)
    dst_x = np.linspace(0, pcm.size - 1, n, dtype=np.float64)
    return np.interp(dst_x, src_x, pcm.astype(np.float64)).astype(np.int16)
