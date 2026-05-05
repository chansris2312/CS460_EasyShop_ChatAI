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

from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    WorkerOptions,
    WorkerPermissions,
    cli,
)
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
    stt = WhisperSTT()
    llm = build_typhoon_llm()
    tts_engine = OmniVoiceTTS()
    vad = silero.VAD.load()

    agent = Agent(instructions=get_system_prompt())
    session = AgentSession(stt=stt, llm=llm, tts=tts_engine, vad=vad)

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
