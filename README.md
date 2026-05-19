# Easy Shop

A Steam key shop with an AI chat assistant. No build step — the backend serves the frontend directly.

- **LLM** — [Typhoon](https://opentyphoon.ai/) (cloud, OpenAI-compatible) powers the AI chat
- **STT** — Typhoon ASR (`typhoon-asr-realtime`) transcribes mic input server-side
- **TTS** — edge-tts (Microsoft neural voices) speaks AI replies server-side

---

## Prerequisites

- Python 3.11+
- A [Typhoon API key](https://opentyphoon.ai/)

---

## Setup (first time only)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Open .env and set TYPHOON_API_KEY
```

---

## Run

```powershell
cd backend
.venv\Scripts\Activate.ps1
uvicorn token_server:app --port 8080
```

Then open **http://localhost:8080** in your browser.

> Do not open `Easy Shop.html` directly from disk — Chrome blocks local file requests needed by Babel.

---

## Environment variables (`backend/.env`)

| Variable | Required | Description |
|---|---|---|
| `TYPHOON_API_KEY` | **Yes** | OpenTyphoon API key — used for LLM and ASR |
| `TYPHOON_MODEL` | No | Default: `typhoon-v2.5-30b-a3b-instruct` |
| `TYPHOON_ASR_MODEL` | No | Default: `typhoon-asr-realtime` |
| `EDGE_TTS_VOICE_TH` | No | Thai TTS voice. Default: `th-TH-PremwadeeNeural` |
| `EDGE_TTS_VOICE_EN` | No | English TTS voice. Default: `en-US-AriaNeural` |
| `TOKEN_SERVER_PORT` | No | Default: `8080` |

See `backend/.env.example` for all options.

---

## Project structure

```
├── backend/
│   ├── token_server.py    # FastAPI: serves frontend + /api/ai, /api/stt, /api/tts, /api/health
│   ├── requirements.txt
│   ├── .env
│   └── .env.example
│
└── frontend/
    ├── Easy Shop.html      # Served at http://localhost:8080
    ├── CLAUDE.md           # Frontend spec (design system, state model, AI wiring)
    └── public/src/
        ├── data.jsx        # Mock game catalog
        ├── voice.jsx       # Typhoon ASR STT + edge-tts TTS via backend
        ├── icons.jsx       # SVG icon set
        ├── app.jsx         # Router + state (loads last)
        ├── page-auth.jsx   # Login / register
        ├── page-shop.jsx   # Game grid + hero banner
        ├── page-product.jsx # Product detail + buy flow
        ├── page-chat.jsx   # AI chat
        ├── page-profile.jsx # Profile + settings
        └── page-history.jsx # Purchase history
```

---

## License

MIT
