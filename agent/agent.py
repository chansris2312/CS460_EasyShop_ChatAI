"""Taco AI agent worker.

LiveKit worker entrypoint that wires the full pipeline:
  Silero VAD  →  faster-whisper STT  →  Typhoon LLM (cloud)  →  OmniVoice TTS

Data-channel events follow CLAUDE.md §5: a one-shot `meta` packet at start,
`stage` packets around each pipeline step, and `transcript` packets for both
user and assistant turns.
"""
from __future__ import annotations

# IMPORTANT: import torch FIRST and force CUDA + cuDNN to bind here, before
# silero/onnxruntime or faster-whisper/ctranslate2 get a chance to load.
# Each of those bundles its own cuDNN DLL; whichever import happens first
# wins the Windows DLL load race process-wide. ctranslate2 4.7.1 ships with
# a cuDNN that doesn't export `cudnnGetLibConfig`, so when torch's CUDA
# code later calls that symbol on the already-loaded DLL we get `Error
# code 127` mid-TTS-inference. Just importing torch isn't enough — the
# cuDNN library is loaded lazily on first use, so we explicitly allocate
# a CUDA tensor and read `cudnn.version()` to force the bind right now.
# Force torch CUDA init before ctranslate2 loads its cuDNN
try:
    import torch  # noqa: F401  — ordering matters; do not reorder this import
    if torch.cuda.is_available():
        torch.zeros(1).cuda()  # forces cuDNN to bind now
        import logging
        logging.getLogger("agent").info(
            f"CUDA pre-initialized: {torch.version.cuda}, "
            f"cuDNN {torch.backends.cudnn.version()}"
        )
except Exception as e:
    pass  # non-fatal, falls back gracefully

import asyncio
import logging
import os
from collections.abc import AsyncGenerator, AsyncIterable
from typing import Any

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    WorkerOptions,
    WorkerPermissions,
    cli,
    tokenize,
)
from livekit.agents import utils as lk_utils
from livekit.agents.voice.room_io import RoomOptions
from livekit.plugins import silero

from plugins import (
    OmniVoiceTTS,
    WhisperSTT,
    build_typhoon_llm,
    get_system_prompt,
)
from utils.transcript import publish_meta, publish_stage, publish_transcript

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("agent")

# ── Parallel-synthesis agent ─────────────────────────────────────────────────
# Sentinel used in the synthesis queue below.
_QUEUE_DONE: object = object()


class TacoAgent(Agent):
    """Agent subclass that pipelines TTS sentence synthesis and streams LLM
    tokens to the frontend as interim transcript packets.

    The framework's default tts_node synthesises sentences sequentially —
    sentence N+1 doesn't start until all of sentence N's PCM frames have
    been pushed to the audio buffer.  Here we fire a synthesis task for
    each sentence as soon as its text is available, so OmniVoice diffusion
    for sentence N+1 runs while sentence N is already playing.  For a
    typical 2-sentence response this eliminates the inter-sentence gap
    entirely.

    Token streaming: each LLM chunk is published over the data channel as
    a transcript packet with final=False so the user sees the response
    building word-by-word.  The conversation_item_added handler in
    entrypoint fires the final=True packet once the full text is confirmed.
    """

    def __init__(self, *, ctx: JobContext, **kwargs) -> None:
        super().__init__(**kwargs)
        self._ctx = ctx

    async def tts_node(  # type: ignore[override]
        self,
        text: AsyncIterable[str],
        model_settings: Any,
    ) -> AsyncGenerator[rtc.AudioFrame, None]:
        activity = self._get_activity_or_raise()
        if activity.tts is None:
            raise RuntimeError(
                "`tts_node` requires tts= in AgentSession."
            )
        tts_engine = activity.tts
        conn_options = activity.session.conn_options.tts_conn_options

        # blingfire handles English sentence boundaries without a hard
        # minimum-length floor (unlike basic.SentenceTokenizer's min=20).
        sent_stream = tokenize.blingfire.SentenceTokenizer(retain_format=True).stream()

        async def _synth_sentence(sentence: str) -> list[rtc.AudioFrame]:
            frames: list[rtc.AudioFrame] = []
            async with tts_engine.synthesize(sentence, conn_options=conn_options) as s:
                async for audio in s:
                    frames.append(audio.frame)
            return frames

        # Up to 4 synthesis tasks may be in flight simultaneously.
        # For 1-3 sentence responses this bound is never reached.
        pending: asyncio.Queue[asyncio.Task[list[rtc.AudioFrame]] | object] = (
            asyncio.Queue(maxsize=4)
        )

        async def _fill_queue() -> None:
            # Push LLM tokens into the sentence tokenizer concurrently with
            # collecting complete sentences and dispatching synthesis tasks.
            async def _push_text() -> None:
                accumulated = ""
                async for chunk in text:
                    accumulated += chunk
                    sent_stream.push_text(chunk)
                    # Publish cumulative text so the frontend can show the
                    # response building word-by-word (final=True comes from
                    # conversation_item_added once the full text is confirmed).
                    asyncio.create_task(
                        publish_transcript(
                            self._ctx,
                            role="assistant",
                            text=accumulated,
                            final=False,
                        )
                    )
                sent_stream.end_input()

            push_task = asyncio.create_task(_push_text())
            try:
                async for ev in sent_stream:
                    sentence = ev.token.strip()
                    if sentence:
                        task: asyncio.Task[list[rtc.AudioFrame]] = asyncio.create_task(
                            _synth_sentence(sentence)
                        )
                        await pending.put(task)
            finally:
                await lk_utils.aio.cancel_and_wait(push_task)

            await pending.put(_QUEUE_DONE)
            await sent_stream.aclose()

        fill_task = asyncio.create_task(_fill_queue())
        try:
            while True:
                item = await pending.get()
                if item is _QUEUE_DONE:
                    break
                frames = await item  # type: ignore[union-attr]
                for frame in frames:
                    yield frame
        finally:
            await lk_utils.aio.cancel_and_wait(fill_task)


async def entrypoint(ctx: JobContext) -> None:
    log.info("Job accepted room=%s", ctx.room.name if ctx.room else "<unknown>")
    await ctx.connect()
    log.info(
        "Connected room=%s identity=%s remote_participants=%d",
        ctx.room.name,
        ctx.room.local_participant.identity if ctx.room.local_participant else "<none>",
        len(ctx.room.remote_participants),
    )
    for p in ctx.room.remote_participants.values():
        log.info(
            "  pre-existing participant identity=%s kind=%s tracks=%d",
            p.identity,
            getattr(p.kind, "name", p.kind),
            len(p.track_publications),
        )

    # ── Room-level diagnostics ───────────────────────────────────────────
    @ctx.room.on("participant_connected")
    def _on_participant_connected(participant) -> None:  # type: ignore[no-untyped-def]
        log.info(
            "→ participant_connected identity=%s kind=%s",
            participant.identity,
            getattr(participant.kind, "name", participant.kind),
        )

    @ctx.room.on("participant_disconnected")
    def _on_participant_disconnected(participant) -> None:  # type: ignore[no-untyped-def]
        log.info(
            "→ participant_disconnected identity=%s reason=%s",
            participant.identity,
            getattr(participant, "disconnect_reason", "<none>"),
        )

    @ctx.room.on("track_published")
    def _on_track_published(publication, participant) -> None:  # type: ignore[no-untyped-def]
        log.info(
            "→ track_published identity=%s kind=%s source=%s sid=%s",
            participant.identity,
            getattr(publication.kind, "name", publication.kind),
            getattr(publication.source, "name", publication.source),
            publication.sid,
        )

    @ctx.room.on("track_subscribed")
    def _on_track_subscribed(track, publication, participant) -> None:  # type: ignore[no-untyped-def]
        log.info(
            "→ track_subscribed identity=%s kind=%s source=%s participant_kind=%s sid=%s",
            participant.identity,
            getattr(track.kind, "name", track.kind),
            getattr(publication.source, "name", publication.source),
            getattr(participant.kind, "name", participant.kind),
            publication.sid,
        )

    @ctx.room.on("track_unsubscribed")
    def _on_track_unsubscribed(track, publication, participant) -> None:  # type: ignore[no-untyped-def]
        log.info(
            "→ track_unsubscribed identity=%s kind=%s sid=%s",
            participant.identity,
            getattr(track.kind, "name", track.kind),
            publication.sid,
        )

    # ── Build pipeline plugins ───────────────────────────────────────────
    stt = WhisperSTT(beam_size=1)
    llm = build_typhoon_llm()
    tts_engine = OmniVoiceTTS()
    vad = silero.VAD.load()

    agent = TacoAgent(ctx=ctx, instructions=get_system_prompt())
    session = AgentSession(
        stt=stt,
        llm=llm,
        tts=tts_engine,
        vad=vad,
        # preemptive_tts: start synthesising the first sentence while VAD is
        # still deciding whether the user has finished speaking.  If the turn
        # is discarded (user said more), the pre-synthesised audio is thrown
        # away; if confirmed, it plays immediately — saving one full OmniVoice
        # diffusion pass (~1-2 s) of perceived latency on every short query.
        turn_handling={
            # Reduce silence wait from 500ms → 200ms: saves ~300ms every turn.
            "endpointing": {"min_delay": 0.2, "max_delay": 1.5},
            "preemptive_generation": {"enabled": True, "preemptive_tts": True},
        },
    )

    # ── Session-level diagnostics ────────────────────────────────────────
    # `user_state_changed` is the session's view of VAD: user goes to
    # "speaking" when VAD detects speech start, back to "listening" when it
    # detects speech end. If we never see "speaking", the agent isn't
    # receiving audio frames from the user's track.
    @session.on("user_state_changed")
    def _on_user_state(ev) -> None:  # type: ignore[no-untyped-def]
        old = getattr(ev, "old_state", "?")
        new = getattr(ev, "new_state", "?")
        if new == "speaking":
            log.info("⚡ VAD speech-START (user %s→%s)", old, new)
        elif old == "speaking":
            log.info("⚡ VAD speech-END   (user %s→%s)", old, new)
        else:
            log.info("⚡ user_state %s→%s", old, new)

    @session.on("error")
    def _on_session_error(ev) -> None:  # type: ignore[no-untyped-def]
        err = getattr(ev, "error", ev)
        source = getattr(ev, "source", "<unknown>")
        log.error("‼ AgentSession error source=%s err=%r", source, err)

    @session.on("close")
    def _on_session_close(ev) -> None:  # type: ignore[no-untyped-def]
        reason = getattr(ev, "reason", "<unknown>")
        error = getattr(ev, "error", None)
        log.warning("✖ AgentSession closed reason=%s error=%r", reason, error)

    @session.on("metrics_collected")
    def _on_metrics(ev) -> None:  # type: ignore[no-untyped-def]
        m = getattr(ev, "metrics", None)
        mtype = getattr(m, "type", None)
        # Only log VAD/STT metrics; LLM/TTS metrics are noisy
        if mtype in ("vad_metrics", "stt_metrics", "eou_metrics"):
            log.info("📊 metrics %s %s", mtype, m)

    # ── Stage events (CLAUDE.md §5.3) ────────────────────────────────────
    # The framework's "thinking" state covers BOTH transcribing and LLM.
    # We split them: state→thinking emits `transcribing`, then the
    # user_input_transcribed hook emits `thinking` once STT is done.
    @session.on("agent_state_changed")
    def _on_state_changed(ev) -> None:  # type: ignore[no-untyped-def]
        new_state = getattr(ev, "new_state", None) or getattr(ev, "state", None)
        if new_state == "thinking":
            asyncio.create_task(publish_stage(ctx, "transcribing"))
        elif new_state == "speaking":
            asyncio.create_task(publish_stage(ctx, "speaking"))
        elif new_state == "listening":
            asyncio.create_task(publish_stage(ctx, "idle"))

    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev) -> None:  # type: ignore[no-untyped-def]
        text = (
            getattr(ev, "transcript", None)
            or getattr(ev, "text", None)
            or ""
        )
        is_final = bool(getattr(ev, "is_final", True))
        if not text:
            return
        asyncio.create_task(
            publish_transcript(ctx, role="user", text=text, final=is_final)
        )
        if is_final:
            asyncio.create_task(publish_stage(ctx, "thinking"))

    @session.on("conversation_item_added")
    def _on_item_added(ev) -> None:  # type: ignore[no-untyped-def]
        item = getattr(ev, "item", None)
        if item is None:
            return
        role = getattr(item, "role", None)
        text = (
            getattr(item, "text_content", None)
            or getattr(item, "content", None)
            or getattr(item, "text", None)
        )
        if role == "assistant" and isinstance(text, str) and text.strip():
            asyncio.create_task(
                publish_transcript(ctx, role="assistant", text=text, final=True)
            )

    # ── Start session, then publish meta exactly once (§5.3) ─────────────
    # close_on_disconnect=False keeps the session alive across transient
    # participant disconnects (e.g. React StrictMode mount churn in dev,
    # tab refreshes, brief network blips). Without this, RoomIO would call
    # _close_soon() the moment the user's participant leaves and the next
    # rejoin would land in a stale session.
    await session.start(
        agent=agent,
        room=ctx.room,
        room_options=RoomOptions(close_on_disconnect=False),
    )
    try:
        linked = session.room_io.linked_participant
        linked_id = linked.identity if linked else "<not yet linked>"
    except RuntimeError:
        linked_id = "<no room_io>"
    log.info(
        "session.start() returned input.audio=%s output.audio=%s linked_participant=%s",
        type(session.input.audio).__name__ if session.input.audio else None,
        type(session.output.audio).__name__ if session.output.audio else None,
        linked_id,
    )
    await publish_meta(
        ctx,
        tts_backend=tts_engine.backend_name,
        whisper_lang=stt.language or "en",
    )

    # Pre-load OmniVoice into VRAM now so the first user turn doesn't pay
    # the model-load penalty mid-conversation.
    async def _warmup_tts() -> None:
        try:
            await tts_engine._ensure_backend()
            log.info("TTS warm-up complete backend=%s", tts_engine.backend_name)
        except Exception:
            log.warning("TTS warm-up failed (non-fatal)", exc_info=True)

    asyncio.create_task(_warmup_tts())
    log.info("Pipeline ready tts_backend=%s", tts_engine.backend_name)


if __name__ == "__main__":
    # The worker registers these permissions with the LiveKit server; the
    # server then mints the agent's per-job token from them. `can_subscribe`
    # is the one that lets the agent read the user's mic — without it
    # subscribe attempts come back as `HasPermission: false`. Defaults match
    # these values today, but pinning them keeps the contract explicit so
    # silent default drift in a future plugin/agents release can't break STT.
    # drain_timeout=5: framework default is 1800s (30 min) which makes
    # Ctrl+C feel like a freeze when an active job is still in the room.
    # 5s is plenty for dev — long enough to flush in-flight TTS frames,
    # short enough that a fast iterate-and-restart loop stays usable.
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            permissions=WorkerPermissions(
                can_publish=True,
                can_subscribe=True,
                can_publish_data=True,
                can_update_metadata=True,
            ),
            ws_url=os.getenv("LIVEKIT_URL", "ws://localhost:7880"),
            api_key=os.getenv("LIVEKIT_API_KEY", "devkey"),
            api_secret=os.getenv("LIVEKIT_API_SECRET", "secret"),
            drain_timeout=5,
        )
    )
