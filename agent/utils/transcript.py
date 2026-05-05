"""Data channel publishing helpers (CLAUDE.md §5).

All four packet shapes from §5.1 — `transcript`, `stage`, `meta`, `error` —
are emitted as JSON over the reliable data channel under a single topic so
the frontend can register one handler. Packet shapes mirror the TS
PipelineEvent union in `frontend/src/lib/types.ts`.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Literal

from livekit.agents import JobContext

log = logging.getLogger("utils.transcript")

DATA_TOPIC = "taco.pipeline"

Stage = Literal["transcribing", "thinking", "speaking", "idle"]
Role = Literal["user", "assistant"]


async def _publish(ctx: JobContext, packet: dict[str, Any]) -> None:
    if ctx.room is None or ctx.room.local_participant is None:
        log.warning("publish skipped (room not ready): %s", packet.get("type"))
        return
    payload = json.dumps(packet, ensure_ascii=False).encode("utf-8")
    try:
        await ctx.room.local_participant.publish_data(
            payload=payload,
            reliable=True,
            topic=DATA_TOPIC,
        )
    except TypeError:
        # Older livekit-rtc versions don't accept `topic=`.
        await ctx.room.local_participant.publish_data(payload=payload, reliable=True)
    log.debug("published %s", packet.get("type"))


async def publish_transcript(
    ctx: JobContext,
    *,
    role: Role,
    text: str,
    final: bool,
) -> None:
    await _publish(
        ctx,
        {"type": "transcript", "role": role, "text": text, "final": final},
    )


async def publish_stage(ctx: JobContext, stage: Stage) -> None:
    await _publish(ctx, {"type": "stage", "stage": stage})


async def publish_meta(
    ctx: JobContext,
    *,
    tts_backend: str,
    whisper_lang: str,
) -> None:
    await _publish(
        ctx,
        {"type": "meta", "tts_backend": tts_backend, "whisper_lang": whisper_lang},
    )


async def publish_error(
    ctx: JobContext,
    *,
    message: str,
    recoverable: bool,
) -> None:
    await _publish(
        ctx,
        {"type": "error", "message": message, "recoverable": recoverable},
    )
