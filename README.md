# Taco AI v2

A local-first AI voice assistant with cloud LLM for strong Thai-language support.

- **STT:** Whisper Medium (faster-whisper, in-process, VAD-gated)
- **LLM:** Typhoon v2.1-12b-instruct via [OpenTyphoon](https://opentyphoon.ai/) (cloud, OpenAI-compatible)
- **TTS:** OmniVoice (k2-fsa/OmniVoice) with pyttsx3 fallback
- **Transport:** LiveKit Agent Framework + LiveKit JS SDK
- **Frontend:** React 19, TanStack Start, TanStack Router, Tailwind v4

Push a mic button or type a message → AI thinks → AI replies with voice. The UI shows every stage of the pipeline in real time.

---

## Prerequisites

- Python 3.11+
- Node.js 20+ and npm
- Docker (for LiveKit server)
- A [Typhoon API key](https://opentyphoon.ai/) — the LLM is cloud-only

---

## One-time setup

### Python (agent)

```bash
cd agent
python -m venv .venv
.venv\Scripts\Activate.ps1          # Windows PowerShell
pip install -r requirements.txt
pip install git+https://github.com/k2-fsa/OmniVoice.git   # try first; pyttsx3 is the fallback
```

Copy and fill in your secrets:

```bash
copy .env.example .env
# Set TYPHOON_API_KEY and LIVEKIT_* values
```

### Frontend

```bash
cd frontend
npm install
copy .env.example .env
# Set VITE_TOKEN_SERVER_URL=http://localhost:8080
```

---

## Running (4 terminals, in order)

**1. LiveKit server**

```bash
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp \
  -e LIVEKIT_KEYS="devkey: secret" livekit/livekit-server --dev
```

**2. Agent worker**

```bash
cd agent
.venv\Scripts\Activate.ps1
python agent.py start
```

**3. Token / API server**

```bash
cd agent
.venv\Scripts\Activate.ps1
uvicorn token_server:app --port 8080
```

**4. Frontend dev server**

```bash
cd frontend
npm run dev
```

Open **http://localhost:5173**

---

## Environment variables

### `agent/.env`

| Variable | Default | Description |
|---|---|---|
| `LIVEKIT_URL` | `ws://localhost:7880` | LiveKit server WebSocket URL |
| `LIVEKIT_API_KEY` | `devkey` | LiveKit API key |
| `LIVEKIT_API_SECRET` | `secret` | LiveKit API secret |
| `TYPHOON_API_KEY` | *(required)* | OpenTyphoon API key |
| `TYPHOON_MODEL` | `typhoon-v2.1-12b-instruct` | Typhoon model ID |
| `WHISPER_MODEL` | `medium` | Whisper model size |
| `WHISPER_DEVICE` | `cpu` | `cpu` or `cuda` |
| `OMNIVOICE_DEVICE` | `cuda:0` | `cpu` or `cuda:0`; auto-falls back if unavailable |
| `OMNIVOICE_SPEAKER_EN` | `taco` | English voice preset |
| `OMNIVOICE_SPEAKER_TH` | `taco_th` | Thai voice preset |

See `agent/.env.example` for the full list.

### `frontend/.env`

| Variable | Default | Description |
|---|---|---|
| `VITE_TOKEN_SERVER_URL` | `http://localhost:8080` | URL of the token/API server |

---

## Architecture

```
User holds mic button
  → browser publishes mic track to LiveKit room
  → agent worker:
      Silero VAD → Whisper STT
                 → Typhoon LLM
                 → OmniVoice TTS
                 → audio frames back to room
  → frontend plays audio + updates UI via data channel events
```

Pipeline states surfaced in the UI: **idle → listening → transcribing → thinking → speaking**

---

## Project structure

```
├── agent/
│   ├── agent.py            # LiveKit worker entrypoint + pipeline
│   ├── token_server.py     # FastAPI: /api/token /api/chat /api/health /healthz
│   ├── plugins/
│   │   ├── stt_whisper.py  # Whisper STT with Silero VAD
│   │   ├── llm_typhoon.py  # Typhoon LLM factory
│   │   └── tts_omnivoice.py # OmniVoice TTS + pyttsx3 fallback
│   ├── utils/
│   │   ├── transcript.py   # publish_transcript() over data channel
│   │   └── health.py       # Health check helpers
│   ├── requirements.txt
│   └── .env.example
│
└── frontend/
    ├── src/
    │   ├── routes/         # TanStack Router pages
    │   ├── components/     # Header, MicButton, PipelineStatus, Transcript, …
    │   ├── hooks/          # useLiveKitAgent, usePipelineStatus, useReconnect, …
    │   └── lib/            # api.ts, types.ts, utils.ts
    ├── package.json
    └── .env.example
```

---

## License

MIT
