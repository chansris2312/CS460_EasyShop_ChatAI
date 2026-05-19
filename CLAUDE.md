# CLAUDE.md — Easy Shop

> **Source of truth for Claude Code.** Read this entire file before writing any code. If something is ambiguous, ask before implementing.

---

## 0. Mission

Easy Shop is a Steam key shop with an AI chat assistant. It's a **standalone HTML frontend** — open `frontend/Easy Shop.html` directly in any browser, no build step needed.

The AI chat is powered by Typhoon (cloud, OpenAI-compatible). Voice input uses Typhoon ASR and TTS uses edge-tts (Microsoft neural voices) — both run through the FastAPI backend.

---

## 1. Tech Stack

| Layer | Technology |
|---|---|
| LLM | Typhoon via OpenTyphoon API (OpenAI-compatible) |
| STT | Typhoon ASR (`typhoon-asr-realtime`) via `/api/stt` |
| TTS | edge-tts (Microsoft neural voices) via `/api/tts` |
| Backend | FastAPI (`backend/token_server.py`) |
| Frontend | Standalone HTML + React 18 via CDN, Babel 7.29.0 |

No database. No build step. No Node.js.

---

## 2. Project Structure

```
├── backend/
│   ├── token_server.py    # FastAPI: /api/ai, /api/health, /healthz
│   ├── requirements.txt
│   ├── .env
│   └── .env.example
│
└── frontend/
    ├── Easy Shop.html      # HTML shell — open directly in browser
    ├── CLAUDE.md           # Easy Shop frontend spec (detailed)
    └── public/src/
        ├── data.jsx        # Mock game catalog + helpers
        ├── voice.jsx       # STT via /api/stt, TTS via /api/tts, AudioContext playback
        ├── icons.jsx       # SVG icon set
        ├── app.jsx         # Router + top-level state (must load last)
        ├── page-auth.jsx   # Login / register
        ├── page-shop.jsx   # Game grid + hero banner
        ├── page-product.jsx # Product detail + buy flow
        ├── page-chat.jsx   # AI chat (calls /api/ai)
        ├── page-profile.jsx # Profile + settings
        └── page-history.jsx # Purchase history
```

---

## 3. Data Flow

```
# AI chat
Easy Shop.html  →  POST /api/ai  { system, messages }  →  Typhoon LLM  →  { text }

# Voice input (mic button)
browser mic  →  MediaRecorder  →  WAV (encoded in-browser)
  →  POST /api/stt  →  Typhoon ASR (typhoon-asr-realtime)  →  { text }

# Voice output (voice mode)
{ text }  →  POST /api/tts  →  edge-tts (th-TH-PremwadeeNeural / en-US-AriaNeural)
  →  MP3  →  AudioContext playback
```

`window.BACKEND_URL` is set in a `<script>` block at the top of `Easy Shop.html`. Change it there to point at a different host.

---

## 4. Backend API

| Endpoint | Method | Request | Response |
|---|---|---|---|
| `/api/ai` | POST | `{ system: string, messages: [{role, content}] }` | `{ text: string }` |
| `/api/stt` | POST | raw WAV body (`Content-Type: audio/wav`) | `{ text: string }` |
| `/api/tts` | POST | `{ text: string }` | MP3 audio (`audio/mpeg`) |
| `/api/health` | GET | — | `{ ok, typhoon, asr_model, tts_voice_th, tts_voice_en, uptime_s }` |
| `/healthz` | GET | — | `{ ok: true }` |

**CORS:** `token_server.py` always includes `"null"` in `ALLOW_ORIGINS` so `file://` requests (opening the HTML directly) are not blocked. Do not remove this.

**Error responses:** Never return 500 with HTML. Always JSON: `{ "error": "...", "message": "...", "recoverable": true }`.

---

## 5. Environment Variables

### `backend/.env`

```bash
# Typhoon LLM + ASR (same API key)
TYPHOON_BASE_URL=https://api.opentyphoon.ai/v1
TYPHOON_MODEL=typhoon-v2.5-30b-a3b-instruct
TYPHOON_ASR_MODEL=typhoon-asr-realtime
TYPHOON_API_KEY=          # required — get one at https://opentyphoon.ai/

# TTS voices (edge-tts — Microsoft neural, free, no key needed)
# Thai options: th-TH-PremwadeeNeural, th-TH-NiwatNeural, th-TH-AcharaNeural
# English options: en-US-AriaNeural, en-US-GuyNeural
EDGE_TTS_VOICE_TH=th-TH-PremwadeeNeural
EDGE_TTS_VOICE_EN=en-US-AriaNeural

# Server
TOKEN_SERVER_PORT=8080
TOKEN_SERVER_ALLOW_ORIGINS=http://localhost:5173
```

`/api/ai` and `/api/stt` return `503` if `TYPHOON_API_KEY` is missing. `/api/tts` (edge-tts) works without any API key.

---

## 6. Startup (Windows)

### One-time setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Set TYPHOON_API_KEY in .env
```

### Run

```bash
cd backend
.venv\Scripts\Activate.ps1
uvicorn token_server:app --port 8080
```

Then open `frontend/Easy Shop.html` directly in your browser. That's all that's needed.

---

## 7. Coding Rules

### Frontend (Easy Shop)

- Each page must export itself on `window` (e.g. `window.PageChat = PageChat`) — files are loaded as separate Babel scripts and do not share scope.
- No global `const styles = {}` — would collide across scripts.
- `app.jsx` must be the **last** `<script>` tag in `Easy Shop.html`.
- Babel pinned to **7.29.0**, React **18.3.1** — do not change versions or SRI hashes.
- All state lives in `App` in `app.jsx`; pages receive props, never set state directly.
- No build tool, no bundler. The prototype must work by opening the HTML file directly.

### Backend (Python)

- Type hints everywhere. Use `logging`, not `print`.
- Prefer `async def` over threads.
- Always return JSON error responses, never HTML.
- Never commit `.env`.

---

## 8. When in doubt

- If something is genuinely ambiguous, **ask before implementing**.
- The full frontend spec (design system, state model, AI wiring, voice details) is in `frontend/CLAUDE.md`.

---

*End of CLAUDE.md*
