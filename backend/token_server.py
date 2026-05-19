"""Easy Shop backend — Typhoon AI proxy + Typhoon ASR STT + edge-tts TTS."""
from __future__ import annotations

import logging
import os
import re
import time
from typing import Any

import pathlib

import edge_tts
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("token_server")

ALLOW_ORIGINS = [
    o.strip()
    for o in os.getenv("TOKEN_SERVER_ALLOW_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]
# Allow requests from file:// (Easy Shop.html opened directly from disk)
if "null" not in ALLOW_ORIGINS:
    ALLOW_ORIGINS.append("null")

TYPHOON_BASE_URL = os.getenv("TYPHOON_BASE_URL", "https://api.opentyphoon.ai/v1")
TYPHOON_API_KEY  = os.getenv("TYPHOON_API_KEY", "")
TYPHOON_MODEL    = os.getenv("TYPHOON_MODEL", "typhoon-v2.1-12b-instruct")
TYPHOON_ASR_MODEL = os.getenv("TYPHOON_ASR_MODEL", "typhoon-asr-realtime")

EDGE_TTS_VOICE_TH = os.getenv("EDGE_TTS_VOICE_TH", "th-TH-PremwadeeNeural")
EDGE_TTS_VOICE_EN = os.getenv("EDGE_TTS_VOICE_EN", "en-US-AriaNeural")

_THAI_RE = re.compile(r"[฀-๿]")
_started_at = time.monotonic()

app = FastAPI(title="Easy Shop Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ── Models ────────────────────────────────────────────────────────────────

class AiMessage(BaseModel):
    role: str
    content: str


class AiRequest(BaseModel):
    system: str = Field(default="", max_length=8000)
    messages: list[AiMessage] = Field(default_factory=list)


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


# ── Endpoints ─────────────────────────────────────────────────────────────

@app.get("/healthz")
async def healthz() -> dict[str, bool]:
    return {"ok": True}


@app.post("/api/ai")
async def ai_complete(req: AiRequest) -> JSONResponse:
    """Direct Typhoon proxy for Easy Shop chat — returns {text} synchronously."""
    if not TYPHOON_API_KEY:
        return JSONResponse(
            status_code=503,
            content={"error": "typhoon_key_missing", "message": "TYPHOON_API_KEY not set in backend/.env", "recoverable": False},
        )

    messages: list[dict[str, str]] = []
    if req.system:
        messages.append({"role": "system", "content": req.system})
    messages.extend({"role": m.role, "content": m.content} for m in req.messages)

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{TYPHOON_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {TYPHOON_API_KEY}", "Content-Type": "application/json"},
            json={"model": TYPHOON_MODEL, "messages": messages, "max_tokens": 512},
        )
        resp.raise_for_status()
        data = resp.json()

    text: str = data["choices"][0]["message"]["content"].strip()
    log.info("ai_complete model=%s out_len=%d", TYPHOON_MODEL, len(text))
    return JSONResponse({"text": text})


@app.post("/api/stt")
async def stt_transcribe(request: Request) -> JSONResponse:
    """Receive WAV audio from browser, forward to Typhoon ASR, return transcript."""
    if not TYPHOON_API_KEY:
        return JSONResponse(
            status_code=503,
            content={"error": "typhoon_key_missing", "message": "TYPHOON_API_KEY not set in backend/.env", "recoverable": False},
        )

    body = await request.body()
    if not body:
        return JSONResponse(status_code=400, content={"error": "empty_audio", "message": "No audio data received"})

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{TYPHOON_BASE_URL}/audio/transcriptions",
            headers={"Authorization": f"Bearer {TYPHOON_API_KEY}"},
            files={"file": ("audio.wav", body, "audio/wav")},
            data={"model": TYPHOON_ASR_MODEL},
        )
        if not resp.is_success:
            log.error("Typhoon ASR error %d: %s", resp.status_code, resp.text)
            return JSONResponse(
                status_code=502,
                content={"error": "asr_failed", "message": f"Typhoon ASR returned {resp.status_code}"},
            )
        data = resp.json()

    text = data.get("text", "").strip()
    log.info("stt transcript=%r", text[:80])
    return JSONResponse({"text": text})


@app.post("/api/tts")
async def tts_synthesize(req: TtsRequest) -> Response:
    """Synthesize text to speech via edge-tts (Microsoft neural voices).
    Auto-detects Thai vs English from the text and picks the right voice.
    Returns audio/mpeg (MP3).
    """
    voice = EDGE_TTS_VOICE_TH if _THAI_RE.search(req.text) else EDGE_TTS_VOICE_EN
    log.info("tts voice=%s text_len=%d", voice, len(req.text))

    communicate = edge_tts.Communicate(req.text, voice=voice)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            chunks.append(chunk["data"])

    if not chunks:
        return JSONResponse(status_code=502, content={"error": "tts_empty", "message": "edge-tts returned no audio"})

    return Response(content=b"".join(chunks), media_type="audio/mpeg")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    uptime_s = int(time.monotonic() - _started_at)
    typhoon_ok = False
    if TYPHOON_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                r = await client.get(
                    f"{TYPHOON_BASE_URL}/models",
                    headers={"Authorization": f"Bearer {TYPHOON_API_KEY}"},
                )
                typhoon_ok = r.status_code == 200
        except Exception:
            pass
    return {
        "ok": typhoon_ok,
        "typhoon": {"reachable": typhoon_ok, "model": TYPHOON_MODEL},
        "asr_model": TYPHOON_ASR_MODEL,
        "tts_voice_th": EDGE_TTS_VOICE_TH,
        "tts_voice_en": EDGE_TTS_VOICE_EN,
        "uptime_s": uptime_s,
    }


# ── Frontend static files ─────────────────────────────────────────────────
_FRONTEND = pathlib.Path(__file__).parent.parent / "frontend"

@app.get("/")
async def serve_index():
    return FileResponse(str(_FRONTEND / "Easy Shop.html"))

# Serve public/src/*.jsx at /public/src/*
app.mount("/public", StaticFiles(directory=str(_FRONTEND / "public")), name="public")


# ── Error handlers ────────────────────────────────────────────────────────

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    first = errors[0] if errors else {}
    field = ".".join(str(p) for p in first.get("loc", []) if p not in ("body",))
    msg = first.get("msg", "Invalid request")
    message = f"{field}: {msg}" if field else msg
    return JSONResponse(
        status_code=422,
        content={"error": "validation_error", "message": message, "recoverable": True},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request, exc: Exception) -> JSONResponse:
    log.exception("Unhandled error")
    return JSONResponse(
        status_code=500,
        content={"error": "internal_error", "message": str(exc), "recoverable": False},
    )
