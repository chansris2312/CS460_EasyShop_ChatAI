"""Taco AI token + chat + health server.

Implements the four endpoints from CLAUDE.md §7. Real probes for /api/health
and real chat dispatch onto the agent data channel are wired in later steps;
shapes here match the contract so the frontend can be built against them.
"""
from __future__ import annotations

import logging
import os
import time
import uuid
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Query
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("token_server")

LIVEKIT_URL = os.getenv("LIVEKIT_URL", "ws://localhost:7880")
LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "devkey")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "secret")
LIVEKIT_ROOM = os.getenv("LIVEKIT_ROOM", "taco-room")
ALLOW_ORIGINS = [
    o.strip()
    for o in os.getenv("TOKEN_SERVER_ALLOW_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]

_started_at = time.monotonic()


def _resolve_device(env_var: str, default: str) -> str:
    """Mirror the plugin-side fallback: if a `cuda*` device is requested
    but torch reports CUDA unavailable, the agent silently downgrades to
    CPU. /api/health should report what actually runs, not what was
    requested. torch is imported lazily so the token server still starts
    when torch isn't installed (e.g. token-server-only deployments)."""
    requested = os.getenv(env_var, default)
    if requested.startswith("cuda"):
        try:
            import torch
            if not torch.cuda.is_available():
                return "cpu"
        except ImportError:
            return "cpu"
    return requested

app = FastAPI(title="Taco AI Token Server", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ── Models ────────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    room: str | None = None


# ── Rate limit: 1 req/sec/room (CLAUDE.md §7.2) ───────────────────────────

_RATE_WINDOW_S = 1.0
_last_chat_at: dict[str, float] = {}


def _check_rate_limit(room: str) -> tuple[bool, int]:
    now = time.monotonic()
    last = _last_chat_at.get(room, 0.0)
    elapsed = now - last
    if elapsed < _RATE_WINDOW_S:
        return False, int((_RATE_WINDOW_S - elapsed) * 1000)
    _last_chat_at[room] = now
    return True, 0


# ── Endpoints ─────────────────────────────────────────────────────────────

@app.get("/healthz")
async def healthz() -> dict[str, bool]:
    return {"ok": True}


@app.get("/api/token")
async def issue_token(username: str = Query(min_length=1, max_length=64)) -> dict[str, str]:
    """Issue a LiveKit access token for `username` joining LIVEKIT_ROOM."""
    try:
        from livekit import api as lk_api

        # All four grant booleans are *also* the library defaults, but they
        # govern whether the agent worker can read this user's mic, so we
        # spell them out — silent default drift here means the agent gets
        # `HasPermission: false` on subscribe and the pipeline never starts.
        token = (
            lk_api.AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
            .with_identity(username)
            .with_name(username)
            .with_grants(
                lk_api.VideoGrants(
                    room_join=True,
                    room=LIVEKIT_ROOM,
                    can_publish=True,
                    can_subscribe=True,
                    can_publish_data=True,
                )
            )
            .to_jwt()
        )
    except Exception as e:
        # Resilient stub so the server is runnable before livekit-api is installed.
        log.warning("LiveKit token generation unavailable (%s) — returning placeholder", e)
        token = f"stub-token-for-{username}"

    return {"token": token, "url": LIVEKIT_URL, "room": LIVEKIT_ROOM}


@app.post("/api/chat")
async def chat(req: ChatRequest) -> JSONResponse:
    room = req.room or LIVEKIT_ROOM
    allowed, retry_after_ms = _check_rate_limit(room)
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"error": "rate_limited", "retry_after_ms": retry_after_ms},
        )

    request_id = uuid.uuid4().hex
    log.info("chat accepted request_id=%s room=%s text_len=%d", request_id, room, len(req.text))
    # Stub: actual publishing onto the agent's data channel is wired once the
    # agent worker is online (step 3+). For now we ack so the frontend timeout
    # contract (§9.3) can be exercised end-to-end.
    return JSONResponse({"ok": True, "request_id": request_id})


@app.get("/api/health")
async def health() -> dict[str, Any]:
    """Aggregate health. Real probes wired by agent/utils/health.py in later steps."""
    uptime_s = int(time.monotonic() - _started_at)
    return {
        "ok": True,
        "typhoon": {"reachable": False, "model": os.getenv("TYPHOON_MODEL", "")},
        "livekit": {"reachable": False, "url": LIVEKIT_URL},
        "whisper": {
            "loaded": False,
            "model": os.getenv("WHISPER_MODEL", "large-v3"),
            "device": _resolve_device("WHISPER_DEVICE", "cpu"),
        },
        "tts_backend": "unknown",
        "uptime_s": uptime_s,
    }


# ── Error handlers: never return HTML 500s (CLAUDE.md §9.2) ──────────────

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request, exc: RequestValidationError
) -> JSONResponse:
    """Normalize FastAPI's default {detail:[...]} into our error shape."""
    errors = exc.errors()
    first = errors[0] if errors else {}
    field = ".".join(str(p) for p in first.get("loc", []) if p not in ("body",))
    msg = first.get("msg", "Invalid request")
    message = f"{field}: {msg}" if field else msg
    return JSONResponse(
        status_code=422,
        content={
            "error": "validation_error",
            "message": message,
            "details": errors,
            "recoverable": True,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request, exc: Exception) -> JSONResponse:
    log.exception("Unhandled error")
    return JSONResponse(
        status_code=500,
        content={"error": "internal_error", "message": str(exc), "recoverable": False},
    )
