# CLAUDE.md — Taco AI v2

> **Source of truth for Claude Code.** Read this entire file before writing any code. Every decision below is intentional. If something seems wrong or missing, ask before changing it.

---

## 0. Mission

Build a **local-first AI voice assistant, with cloud LLM for better Thai language support** — minimal, focused UI.

STT and TTS run locally (Whisper + OmniVoice). The LLM is Typhoon (cloud, OpenAI-compatible) — chosen over a local Mistral 7B because its Thai responses are materially stronger, which is the core use case.

The user pushes a mic button or types a message → the AI thinks → the AI replies with voice. The UI clearly shows what stage the pipeline is in at all times (idle → listening → thinking → speaking).

**Design philosophy: one screen, one purpose. No tabs, no admin panels, no clutter.**

---

## 1. Tech Stack (locked — do not substitute)

| Layer | Technology | Notes |
|---|---|---|
| STT | Whisper Medium via faster-whisper | In-process, VAD-gated |
| LLM | Typhoon (typhoon-v2.1-12b-instruct) via OpenTyphoon API | OpenAI-compatible at https://api.opentyphoon.ai/v1 |
| TTS | **OmniVoice (k2-fsa/OmniVoice)** | Primary. Pyttsx3 fallback if install fails |
| VAD | Silero VAD | via livekit-plugins-silero |
| Transport | LiveKit Agent Framework (Python) + LiveKit JS SDK | Real-time audio + data channel |
| Frontend | React 19, TanStack Start (SSR), TanStack Router, Tailwind v4, shadcn/ui | |
| Token auth | FastAPI | Single server for token + chat + stats + health |
| Build tool | Vite 7 via @lovable.dev/vite-tanstack-config | Do not add plugins manually |
| Package manager | **npm** (NOT bun) | bun is not installed |
| Deploy target | Cloudflare Workers (wrangler.jsonc) | Frontend only |

No database. All session state is in-memory.

---

## 2. UI Specification (this is the whole UI)

The entire interface is **one screen, vertically centered, mobile-first**.

```
┌─────────────────────────────────────┐
│         Taco AI                     │  ← header with status dot
│         ● listening                 │
│                                     │
│                                     │
│         ┌───────────┐               │
│         │           │               │  ← big mic button (push to talk)
│         │    🎙     │               │     animates while held / speaking
│         │           │               │
│         └───────────┘               │
│                                     │
│      [ pipeline status pill ]       │  ← idle / listening / thinking / speaking
│                                     │
│  ┌─────────────────────────────┐    │
│  │ Type a message...           │ ▶  │  ← text input + send button
│  └─────────────────────────────┘    │
│                                     │
│  ─────────── transcript ─────────   │
│  You: hey what's the weather        │  ← scrollable conversation
│  AI: I don't have weather access... │     newest at bottom
│                                     │
└─────────────────────────────────────┘
```

### 2.1 Components (only these exist)

| Component | Purpose |
|---|---|
| `Header` | App name + agent status dot (grey/green/amber/blue based on state) |
| `MicButton` | Big circular push-to-talk button. Hold to record, release to send. Animates with mic level. |
| `PipelineStatus` | Pill showing current stage with icon + label. **Always visible.** |
| `TextInput` | Text field + send button. Disabled while agent is thinking/speaking. |
| `Transcript` | Scrollable list of message bubbles. User right, AI left. Auto-scrolls to latest. |
| `ConnectModal` | Username prompt on first load. |
| `ReconnectBanner` | Top banner shown only during reconnect attempts. |

### 2.2 Pipeline status states (the most important UX element)

The `PipelineStatus` pill is **always visible** and shows exactly what the AI is doing right now:

| State | Pill text | Color | Icon |
|---|---|---|---|
| `idle` | "Ready" | grey | dot |
| `connecting` | "Connecting…" | amber | spinner |
| `listening` | "Listening…" | green | mic with pulse |
| `transcribing` | "Transcribing…" | blue | waveform |
| `thinking` | "Thinking…" | violet | thinking dots animation |
| `speaking` | "Speaking…" | orange | speaker with pulse |
| `error` | "Something went wrong — retrying" | red | warning |

These map 1:1 from `agentState` plus extra states we derive from data channel events (see §5.2).

### 2.3 Animations / micro-interactions

- Mic button: `active:scale-95`, ring pulse when recording, hue shift while agent speaks
- Pipeline pill: smooth color transition (300ms), state changes never jump
- Transcript bubbles: fade-in + slide-up on append (50ms stagger)
- Status dot in header: `animate-pulse` only when in `listening` state
- Interim transcripts: 60% opacity → 100% on `final: true`, transitioned over 300ms

### 2.4 Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` (hold) | Push to talk (only when text input not focused) |
| `Enter` | Send text message |
| `Esc` | Cancel current recording / dismiss reconnect banner |

---

## 3. Project Structure

```
D:/Projects/TacoAI_v2/
├── CLAUDE.md                          ← this file
├── README.md                          ← user-facing setup guide
│
├── frontend/
│   ├── src/
│   │   ├── routes/
│   │   │   ├── __root.tsx             # HTML shell, LiveKit styles
│   │   │   └── index.tsx              # Main screen — composes the 6 components
│   │   ├── components/
│   │   │   ├── ui/                    # shadcn/ui (NEVER edit)
│   │   │   ├── Header.tsx
│   │   │   ├── MicButton.tsx
│   │   │   ├── PipelineStatus.tsx
│   │   │   ├── TextInput.tsx
│   │   │   ├── Transcript.tsx
│   │   │   ├── ConnectModal.tsx
│   │   │   ├── ReconnectBanner.tsx
│   │   │   └── ErrorBoundary.tsx
│   │   ├── hooks/
│   │   │   ├── useLiveKitAgent.tsx    # ConnectionProvider + central state
│   │   │   ├── useReconnect.ts        # Exponential backoff retry logic
│   │   │   ├── usePipelineStatus.ts   # Derives PipelineState from agent + data channel
│   │   │   ├── useKeyboardShortcuts.ts
│   │   │   └── usePersistedTranscript.ts  # sessionStorage-backed transcript
│   │   └── lib/
│   │       ├── utils.ts
│   │       ├── api.ts                 # sendChat(), fetchHealth()
│   │       └── types.ts               # Shared TS types (TranscriptPacket, etc.)
│   ├── package.json
│   ├── .env                           # VITE_TOKEN_SERVER_URL=http://localhost:8080
│   ├── .env.example
│   └── vite.config.ts                 # NEVER add plugins manually
│
└── agent/
    ├── agent.py                       # LiveKit worker entrypoint, pipeline, transcript bridge
    ├── token_server.py                # FastAPI: /api/token, /api/chat, /api/health, /healthz
    ├── plugins/
    │   ├── __init__.py
    │   ├── stt_whisper.py             # WhisperSTT (faster-whisper, VAD-gated)
    │   ├── llm_typhoon.py             # build_typhoon_llm() — OpenTyphoon factory
    │   └── tts_omnivoice.py           # OmniVoiceTTS with pyttsx3 fallback (see §6)
    ├── utils/
    │   ├── __init__.py
    │   ├── transcript.py              # publish_transcript() — typed JSON over data channel
    │   └── health.py                  # check_typhoon(), check_tts_backend(), check_whisper()
    ├── requirements.txt
    ├── .env
    └── .env.example
```

---

## 4. Data flow (end to end)

```
User holds mic button
  → browser publishes mic track to LiveKit room
  → agent worker:
      Silero VAD → Whisper STT (publishes "transcribing" event)
                 → final transcript published as TranscriptPacket{role:"user", final:true}
                 → Typhoon LLM (publishes "thinking" event)
                 → each LLM token published as TranscriptPacket{role:"assistant", final:false}
                    (cumulative text grows word-by-word on the frontend)
                 → response chunked into sentences for parallel TTS synthesis
                 → OmniVoice TTS (publishes "speaking" event)
                    sentence N+1 synthesised while sentence N is playing
                 → audio frames published back to room
                 → publishes TranscriptPacket{role:"assistant", final:true} on completion
  → frontend:
      receives audio track → plays through speakers + drives MicButton hue
      receives data channel packets → updates Transcript + PipelineStatus
      interim assistant bubbles (opacity 60%) grow token-by-token → snap to 100% on final
```

---

## 5. Data channel protocol

### 5.1 Packet types (all JSON over reliable data channel)

```typescript
// frontend/src/lib/types.ts

export type PipelineEvent =
  | { type: "stage"; stage: "transcribing" | "thinking" | "speaking" | "idle" }
  | { type: "transcript"; role: "user" | "assistant"; text: string; final: boolean }
  | { type: "error"; message: string; recoverable: boolean }
  | { type: "meta"; tts_backend: "omnivoice" | "pyttsx3"; whisper_lang: string };
```

### 5.2 Why both `agentState` AND `stage` events?

LiveKit's `agentState` only knows: `disconnected | connecting | initializing | listening | thinking | speaking`.

But we want to show the user when the agent is **transcribing** vs **thinking** — these are both "thinking" in LiveKit's view. So the agent publishes explicit `stage` events around each pipeline step, and `usePipelineStatus.ts` merges them with `agentState` to produce the final UI state.

### 5.3 Publishing rules (Python side)

- Publish `stage: "transcribing"` immediately after VAD ends and before Whisper starts
- Publish `stage: "thinking"` immediately after final user transcript, before Typhoon call
- Publish each LLM token as `transcript{role:"assistant", text:<cumulative>, final:false}` — text grows with each token
- Publish `stage: "speaking"` immediately after first TTS sentence is queued
- Publish `stage: "idle"` after final TTS audio frame is sent
- Publish `transcript{role:"assistant", text:<full>, final:true}` from `conversation_item_added` once the full response is confirmed
- Publish `meta` packet **once** when the agent connects (so frontend knows TTS backend)

**Token streaming implementation:** `TacoAgent.__init__` accepts `ctx: JobContext`. Inside `tts_node._push_text()`, each token chunk is accumulated into a running string and published as an interim transcript packet via `asyncio.create_task`. The final packet from `conversation_item_added` always arrives last (tasks are FIFO on the asyncio event loop), so `mergeTranscript` on the frontend correctly promotes the interim bubble to final.

---

## 6. OmniVoice integration (try real first, fall back gracefully)

This is the **most important reliability decision**. We want OmniVoice to work, but we cannot let an install failure brick the whole app.

### 6.1 Install order (in `agent/setup.py` or a setup script)

```bash
# 1. Try official install
pip install git+https://github.com/k2-fsa/OmniVoice.git

# 2. If that fails, log the error clearly and continue
# 3. pyttsx3 is always installed as a guaranteed fallback
pip install pyttsx3
```

### 6.2 Runtime behavior in `tts_omnivoice.py`

The plugin has three concerns layered on top of each other; do not collapse them.

**1. Backend selection (OmniVoice vs pyttsx3) at module load.** Same as the original spec — try the real import first, log the exact error if it fails, set the module-level `TTS_BACKEND` constant for the meta packet.

**2. Preset registry + per-utterance language detection.** OmniVoice has no built-in named speakers. Voice is selected via `instruct=` (voice-design) or `ref_audio=` (voice-clone). We use voice-design only and ship a fixed `_PRESETS` map at module level, e.g. `"taco" → {"instruct": "male, young adult, american accent", "language": "en"}`. The instruct vocabulary is **not free-form** — only this set is honored:

  - **accents:** `american, australian, british, canadian, chinese, indian, japanese, korean, portuguese, russian` (no thai accent)
  - **age:** `child, teenager, young adult, middle-aged, elderly`
  - **gender:** `female, male`
  - **pitch:** `very low, low, moderate, high, very high`
  - **misc:** `whisper`

  Anything else is silently ignored. Thai presets therefore only carry gender + age; Thai pronunciation comes from `language="th"` on `generate()`, not the instruct string.

  Per-utterance language detection: `_THAI_RE = re.compile(r"[฀-๿]")`. Any Thai char anywhere in the text → Thai preset; else English. Detection happens in `_OmniVoiceChunkedStream._run` per call, not at construction time. The resolved `(preset_name, instruct, language)` is logged as `TTS using preset=X for {Thai|English} text`.

**3. LiveKit AudioEmitter API (livekit-agents 1.5.6+).** `ChunkedStream._run` receives an `output_emitter: tts.AudioEmitter` argument and audio MUST go through it:

```python
async def _run(self, output_emitter: tts.AudioEmitter) -> None:
    output_emitter.initialize(
        request_id=..., sample_rate=24000, num_channels=1, mime_type="audio/pcm",
    )
    async for pcm_bytes in backend.synthesize(text, instruct=..., language=...):
        output_emitter.push(pcm_bytes)
```

Pushing to `self._event_ch` directly (the pre-1.5 API) bypasses the emitter. The framework then sees `pushed_duration() <= 0.0` and raises `APIError("no audio frames were pushed for text: ...")` for every utterance — silent failure where transcripts work but no audio plays.

**4. CUDA-availability fallback.** `_OmniVoiceBackend.__init__` checks `torch.cuda.is_available()` before `.to(device)`. If a `cuda*` device is requested but unavailable, it logs a warning and downgrades to `cpu`. Same pattern is mirrored in `WhisperSTT._ensure_loaded` (also downgrades `compute_type=float16` → `int8`). Default `OMNIVOICE_DEVICE` and `WHISPER_DEVICE` are now `cpu` so a fresh checkout never hangs trying to grab a GPU that isn't there.

### 6.3 Tell the user which backend is active

- The agent publishes a `meta` packet on connect with `tts_backend: "omnivoice" | "pyttsx3"`
- The frontend stores it in `useLiveKitAgent` state
- If `pyttsx3`, show a small badge under the header: "Voice: fallback mode"
- The `/api/health` endpoint also includes `tts_backend` for diagnostic checks

### 6.4 Goal: make OmniVoice work

When implementing, the agent **must** attempt the real OmniVoice install first. The fallback is for resilience, not laziness. If OmniVoice fails to install, log the exact error so the user can fix it. Do not silently default to pyttsx3.

---

## 7. Backend API

| Endpoint | Method | Request | Response |
|---|---|---|---|
| `/api/token` | GET | `?username=string` | `{ token, url, room }` |
| `/api/chat` | POST | `{ text: string }` | `{ ok: true, request_id: string }` |
| `/api/health` | GET | — | `{ ok, typhoon, livekit, whisper, tts_backend, uptime_s }` |
| `/healthz` | GET | — | `{ ok: true }` |

### 7.1 `/api/health` returns real checks

```python
{
  "ok": true,
  "typhoon": { "reachable": true, "model": "typhoon-v2.1-12b-instruct" },
  "livekit": { "reachable": true, "url": "ws://localhost:7880" },
  "whisper": { "loaded": true, "model": "medium", "device": "cuda" },
  "tts_backend": "omnivoice",
  "uptime_s": 1234
}
```

### 7.2 Rate limit on `/api/chat`

- Max 1 request per second per room
- Returns `429` with `{ error: "rate_limited", retry_after_ms: 500 }` if exceeded

---

## 8. Reconnect logic (a hard requirement, not optional)

In `useReconnect.ts`:

```typescript
// Exponential backoff: 2s → 4s → 8s → 16s → 30s (cap)
// Max 5 attempts before showing "Connection lost. Refresh to retry."
```

The `ReconnectBanner` shows during retry attempts with the current attempt number and seconds until next try. User can press `Esc` to cancel and stay disconnected.

**Agent side:** `session.start()` is called with `RoomOptions(close_on_disconnect=False)`. The framework default is `True`, which would tear down the agent's session the moment the user's participant flickers (page reload, brief network blip). With this off, the same job continues processing the user when they rejoin instead of being stuck waiting for a fresh dispatch that the LiveKit server isn't going to issue (the room still exists). Do not remove this — it's the difference between a working reconnect and "the agent only got dispatched once."

---

## 9. Error handling

### 9.1 Frontend: every section wrapped in `ErrorBoundary`

```typescript
<ErrorBoundary fallback={<SectionError onRetry={...} />}>
  <Transcript />
</ErrorBoundary>
```

### 9.2 Backend: structured error responses

```python
# Never return 500 with HTML. Always JSON.
{ "error": "typhoon_unreachable", "message": "...", "recoverable": true }
```

### 9.3 TextInput timeout feedback

After POST `/api/chat`, start an 8-second timer. If no `transcript` packet with `role: "assistant", final: true` arrives, show:
> "No response received. Try again."

---

## 10. Environment variables

### `agent/.env`

CPU is the safe default for `WHISPER_DEVICE` and `OMNIVOICE_DEVICE` — both plugins downgrade automatically (see §6.2) but starting in CPU avoids a noticeable load delay when CUDA is held by a previous process. Override to `cuda` / `cuda:0` on machines with a working GPU.

```bash
# LiveKit
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
LIVEKIT_ROOM=taco-room

# Typhoon LLM (OpenTyphoon, OpenAI-compatible)
# Cloud LLM chosen for stronger Thai-language responses (§0).
# Get an API key at https://opentyphoon.ai/. Never commit the real key.
TYPHOON_BASE_URL=https://api.opentyphoon.ai/v1
TYPHOON_MODEL=typhoon-v2.5-30b-a3b-instruct
TYPHOON_API_KEY=
# Bilingual system prompt — Typhoon mirrors the user's language so STT and
# TTS agree on which preset to use. Numbered rules + ALL-CAPS keywords
# because softer wording ("reply in the same language") let the previous
# Mistral 7B mix scripts mid-sentence; explicit "ENTIRELY in Thai. No
# English words." is what made it stick. Typhoon hasn't been re-tested
# against softer wording — keeping the strict format until it has.
# Keep on one line so dotenv parses cleanly.
SYSTEM_PROMPT=You are Taco, a helpful AI voice assistant. Rules you must always follow: 1. ALWAYS reply in the SAME language the user used. 2. If the user speaks Thai, reply ENTIRELY in Thai. No English words. 3. If the user speaks English, reply ENTIRELY in English. No Thai words. 4. Be concise - voice responses should be 1-3 sentences maximum. 5. Never explain what language you are using or that you are translating. 6. Just answer the question directly and naturally.

# Whisper
WHISPER_MODEL=large-v3
WHISPER_DEVICE=cuda            # cpu if no GPU; float16 → int8 fallback on CPU
WHISPER_COMPUTE_TYPE=int8
WHISPER_LANGUAGE=              # blank = auto-detect (needed for Thai)

# OmniVoice
# OmniVoice goes through torch (unlike Whisper/ctranslate2), so GPU here
# requires a CUDA torch wheel: `pip install torch --index-url
# https://download.pytorch.org/whl/cu124`. The CUDA-availability fallback
# in tts_omnivoice.py downgrades to CPU silently if torch is the cpu-only
# wheel, so cuda:0 stays safe on machines without GPU.
OMNIVOICE_MODEL=k2-fsa/OmniVoice
OMNIVOICE_DEVICE=cuda:0        # cpu to force CPU even on GPU machines
# num_step=8 halves diffusion VRAM and synth time at a small quality cost.
# Was tuned for the 6GB budget alongside a local Ollama (~4GB) + Whisper;
# now that the LLM is cloud (Typhoon), there's headroom to bump back to
# the OmniVoice default of 16 if quality matters more than latency.
OMNIVOICE_NUM_STEP=4
# Per-language voice presets (see §6.2). Auto-selected from response text:
#   any Thai char → OMNIVOICE_SPEAKER_TH, otherwise OMNIVOICE_SPEAKER_EN
# Available: taco, aria, brit (English) / taco_th, aria_th (Thai).
# Unknown name → "auto" (model picks its own voice).
OMNIVOICE_SPEAKER_EN=taco
OMNIVOICE_SPEAKER_TH=taco_th

# VAD
VAD_AGGRESSIVENESS=2          # 0-3, higher = more aggressive

# Token server
TOKEN_SERVER_ALLOW_ORIGINS=http://localhost:5173
TOKEN_SERVER_PORT=8080
```

### `frontend/.env`

```bash
VITE_TOKEN_SERVER_URL=http://localhost:8080
```

---

## 11. Startup order (Windows)

### One-time setup

```bash
# Python
cd agent
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install git+https://github.com/k2-fsa/OmniVoice.git    # try first
# pyttsx3 is in requirements.txt as the fallback

# LLM
# No local model pull — Typhoon is cloud. Make sure TYPHOON_API_KEY is
# set in agent/.env before starting the agent (get a key at opentyphoon.ai).

# Frontend
cd ../frontend
npm install
```

### 4 terminals (in this order)

```bash
# 1. LiveKit server
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp \
  -e LIVEKIT_KEYS="devkey: secret" livekit/livekit-server --dev

# 2. Agent
cd agent && .venv\Scripts\Activate.ps1 && python agent.py start

# 3. Token server
cd agent && .venv\Scripts\Activate.ps1
uvicorn token_server:app --port 8080

# 4. Frontend
cd frontend && npm run dev
```

Open: **http://localhost:5173**

---

## 12. What "working" looks like

1. Page loads → `ConnectModal` asks for username
2. Enter name → modal closes, main screen renders
3. `PipelineStatus` shows "Ready" (grey)
4. Header status dot is green (connected)
5. If TTS fell back to pyttsx3, a small "Voice: fallback mode" badge appears
6. Hold the mic button → status pill changes to "Listening…" with green pulse
7. Speak → release → pill changes through "Transcribing…" → "Thinking…" → "Speaking…"
8. Mic button hue-shifts while AI speaks
9. Transcript appears: user message right-aligned, AI message left-aligned
10. Type in text input + Enter → same flow without the "Listening" stage
11. Pipeline returns to "Ready" when AI finishes speaking
12. If LiveKit drops → `ReconnectBanner` appears → auto-retries with backoff
13. Refresh the page → transcript persists for the tab session (sessionStorage)

---

## 13. Coding conventions (strict)

- **TypeScript:** no `any`. Use `unknown` and narrow.
- **No `<form>` tags.** Use `onClick` / `onChange` handlers.
- **Never edit:** `routeTree.gen.ts`, `vite.config.ts`, anything in `src/components/ui/`
- **Tailwind v4:** no `tailwind.config.js`. Use `@theme inline` in `styles.css`.
- **Use npm,** not bun.
- **Components > 100 lines** get extracted to their own file. Smaller stays inline.
- **Python:** type hints everywhere. Prefer `async def` over threads. Use `logging` not `print`.
- **Imports:** absolute paths in frontend (`@/components/...`), relative in agent.
- **Commits:** one logical change per commit. Never commit `.env` or `node_modules`.
- **TTS plugins:** `ChunkedStream._run` must accept `output_emitter: tts.AudioEmitter` and push frames via `output_emitter.push(...)`. Writing to `self._event_ch` directly works in older livekit-agents but silently produces no audio in 1.5.6+ (see §6.2).
- **Parallel TTS synthesis:** `TacoAgent.tts_node` fires a synthesis task per sentence as soon as its text is ready, so OmniVoice diffusion for sentence N+1 overlaps playback of sentence N. Do not revert to sequential synthesis.
- **Token streaming:** `TacoAgent` stores `ctx` and publishes cumulative interim transcript packets from `tts_node._push_text`. Do not remove — this is the "words appear as the AI thinks" UX.
- **React `<StrictMode>` is currently OFF** in `frontend/src/main.tsx`. In dev it double-mounts `<LiveKitRoom>`, which connects→disconnects→reconnects the user participant; combined with default `close_on_disconnect=True` on the agent, this killed the session before any audio could flow. We compensated on the agent side (§8) but kept StrictMode off for now. Re-enable only after `<LiveKitRoom>` is wrapped in something idempotent across remounts.

---

## 14. Design tokens (Tailwind classes)

| Token | Class | Use |
|---|---|---|
| Surface | `bg-surface`, `bg-surface-soft`, `bg-surface-raised` | Layered backgrounds |
| Brand | `bg-brand`, `bg-brand-soft` | Mic button, accents |
| Text | `text-primary`, `text-muted-foreground` | Hierarchy |
| Status colors | `text-status-{idle,listening,thinking,speaking,error}` | Pipeline pill |
| Voice accent | `bg-voice-ember` | Active mic glow |
| Shadows | `app-shell-shadow`, `mic-shadow` | Depth |
| Animations | `voice-pulse`, `soft-enter`, `status-shift` | Micro-interactions |

---

## 15. Out of scope (do not build)

- Admin panel / stats dashboard
- Mode tabs (Speak / Text / History / Admin)
- Cloud sync / multi-device sync
- User accounts / authentication beyond username
- Database / long-term persistence
- ~~Streaming token-level Typhoon output~~ (implemented — see §5.3)
- Multi-language UI (English only for v2)

---

## 16. v2 priority order (for Claude Code to follow)

1. **Scaffold project structure** (folders, package.json, requirements.txt, .env.example)
2. **Backend skeleton:** token_server.py with all 4 endpoints returning stubs
3. **Agent skeleton:** agent.py wired to LiveKit, no pipeline yet
4. **STT plugin** with Silero VAD gating
5. **LLM plugin** (Typhoon / OpenTyphoon)
6. **TTS plugin** with OmniVoice + pyttsx3 fallback (try real first!)
7. **Data channel protocol** + `publish_transcript` + stage events
8. **Frontend skeleton:** ConnectModal + main screen with placeholder components
9. **`useLiveKitAgent` hook** + ConnectionProvider
10. **MicButton** with PTT + audio level visualization
11. **PipelineStatus** with all 7 states wired
12. **Transcript** with persistence
13. **TextInput** with timeout feedback
14. **Reconnect logic** + ReconnectBanner
15. **Error boundaries** + structured error handling
16. **Keyboard shortcuts**
17. **Polish pass:** transitions, animations, hue shifts

Each step should result in a runnable state. Do not skip ahead.

---

## 17. When in doubt

- Check if it's listed under §15 "Out of scope" — if yes, don't build it
- Check if it's in §13 "Coding conventions" — if yes, follow it exactly
- If something is genuinely ambiguous, **ask before implementing** rather than guessing

---

*End of CLAUDE.md*
