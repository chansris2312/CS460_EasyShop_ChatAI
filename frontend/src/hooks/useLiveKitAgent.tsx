// Central LiveKit agent state (CLAUDE.md §3, §5).
//
// `ConnectionProvider` owns the lifecycle: it fetches a token from the
// token-server, mounts `<LiveKitRoom>` to manage the underlying Room, and
// renders `<AgentBridge>` inside that context to subscribe to data-channel
// events and expose the unified state via `useLiveKitAgent`.
//
// Pipeline-state derivation (§5.2): we merge LiveKit's `agentState` with our
// own explicit `stage` events so the UI can distinguish "transcribing" from
// "thinking" — both of which are just "thinking" at the LiveKit layer.
//
// Mic publishing (startMic/stopMic) and reconnect backoff land in steps 10
// and 14 respectively. They're declared here as no-ops so consumers can
// already depend on the hook's surface.
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useDataChannel,
  useRoomContext,
  useVoiceAssistant,
} from "@livekit/components-react";
import {
  ConnectionState,
  createLocalAudioTrack,
  type LocalAudioTrack,
  Track,
} from "livekit-client";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { usePersistedTranscript } from "./usePersistedTranscript";
import { useReconnect, type ReconnectState } from "./useReconnect";
import { ApiError, fetchToken, sendChat } from "@/lib/api";
import {
  type ConnectionInfo,
  DATA_TOPIC,
  type PipelineEvent,
  type PipelineState,
  type Stage,
  type TranscriptMessage,
  type TtsBackend,
} from "@/lib/types";

type AgentError = { message: string; recoverable: boolean };

// Result of a `startMic` attempt (consumed by the UI to decide whether to
// flash a "press received but blocked" indicator):
//   "ok"      — mic track was published successfully
//   "blocked" — couldn't start (no connection, mic permission, publish failed,
//               or a previous start is still in flight); the user pressed but
//               the system stopped them
//   "aborted" — user released between async steps; not a failure
export type StartMicResult = "ok" | "blocked" | "aborted";

export type LiveKitAgentState = {
  connectionState: ConnectionState;
  pipelineState: PipelineState;
  username: string | null;
  roomName: string | null;

  // Server-reported metadata from the one-shot `meta` packet (§5.3).
  ttsBackend: TtsBackend | null;
  whisperLang: string | null;

  // Conversation log (persistence lands in step 12).
  messages: TranscriptMessage[];
  appendMessage: (msg: Omit<TranscriptMessage, "id" | "timestamp">) => void;
  clearMessages: () => void;

  lastError: AgentError | null;
  clearError: () => void;

  // Mic / PTT — wired in step 10.
  isMicPublishing: boolean;
  micLevel: number;
  startMic: () => Promise<StartMicResult>;
  stopMic: () => Promise<void>;

  // Text chat via /api/chat (§7).
  sendText: (text: string) => Promise<void>;
  // §9.3: true if the 8s post-send window elapsed without an assistant-final
  // transcript. Cleared by the next send or by `clearChatTimeout`.
  chatTimedOut: boolean;
  clearChatTimeout: () => void;

  // Reconnect status (§8). `isReconnecting` is the banner-visibility flag —
  // true while we're between drops and either retrying or exhausted, but
  // false after the user cancels.
  reconnect: ReconnectState & { isReconnecting: boolean };
};

const IDLE_RECONNECT: LiveKitAgentState["reconnect"] = {
  attempt: 0,
  maxAttempts: 5,
  secondsUntilNext: 0,
  isExhausted: false,
  cancelled: false,
  isReconnecting: false,
  cancel: () => {},
};

const AgentContext = createContext<LiveKitAgentState | null>(null);

export function useLiveKitAgent(): LiveKitAgentState {
  const ctx = useContext(AgentContext);
  if (!ctx) {
    throw new Error(
      "useLiveKitAgent must be used inside <ConnectionProvider>",
    );
  }
  return ctx;
}

// ── Provider ──────────────────────────────────────────────────────────────

type ProviderProps = {
  username: string | null;
  children: ReactNode;
};

type LkStatus = "idle" | "connected" | "lost";

export function ConnectionProvider({ username, children }: ProviderProps) {
  const [conn, setConn] = useState<ConnectionInfo | null>(null);
  const [tokenError, setTokenError] = useState<AgentError | null>(null);
  const [lkStatus, setLkStatus] = useState<LkStatus>("idle");
  // Bumping this key forces `<LiveKitRoom>` to remount, which is how we
  // trigger a fresh connect on each reconnect attempt.
  const [reconnectKey, setReconnectKey] = useState(0);

  useEffect(() => {
    if (!username) {
      setConn(null);
      setTokenError(null);
      return;
    }
    let cancelled = false;
    setTokenError(null);
    fetchToken(username)
      .then((info) => {
        if (!cancelled) setConn(info);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof ApiError
            ? `token server returned ${err.status}`
            : err instanceof Error
              ? err.message
              : "token request failed";
        setTokenError({ message, recoverable: false });
        setConn(null);
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  // A new credential set means a fresh connection cycle — reset the
  // reconnect machinery so a previous tab's exhausted state doesn't bleed
  // into this one.
  useEffect(() => {
    setLkStatus("idle");
    setReconnectKey(0);
  }, [conn?.token]);

  const reconnectState = useReconnect({
    enabled: lkStatus === "lost",
    onAttempt: () => setReconnectKey((k) => k + 1),
  });

  // Pre-connection: provide a minimal context so consumers don't crash.
  if (!username || !conn) {
    return (
      <DisconnectedShell username={username} tokenError={tokenError}>
        {children}
      </DisconnectedShell>
    );
  }

  const reconnect: LiveKitAgentState["reconnect"] = {
    ...reconnectState,
    isReconnecting: lkStatus === "lost" && !reconnectState.cancelled,
  };

  return (
    <LiveKitRoom
      key={reconnectKey}
      serverUrl={conn.url}
      token={conn.token}
      connect
      audio={false}
      video={false}
      onConnected={() => setLkStatus("connected")}
      onDisconnected={() => setLkStatus("lost")}
    >
      <RoomAudioRenderer />
      <AgentBridge username={username} reconnect={reconnect}>
        {children}
      </AgentBridge>
    </LiveKitRoom>
  );
}

// ── Disconnected shell (no LiveKit room mounted yet) ──────────────────────

type DisconnectedProps = {
  username: string | null;
  tokenError: AgentError | null;
  children: ReactNode;
};

function DisconnectedShell({
  username,
  tokenError,
  children,
}: DisconnectedProps) {
  const { messages, appendMessage, clearMessages } = usePersistedTranscript(
    username,
  );

  const value: LiveKitAgentState = useMemo(
    () => ({
      connectionState: ConnectionState.Disconnected,
      pipelineState: tokenError
        ? "error"
        : username
          ? "connecting"
          : "idle",
      username,
      roomName: null,
      ttsBackend: null,
      whisperLang: null,
      messages,
      appendMessage,
      clearMessages,
      lastError: tokenError,
      clearError: () => {},
      isMicPublishing: false,
      micLevel: 0,
      startMic: async () => "blocked" as StartMicResult,
      stopMic: async () => {},
      sendText: async () => {
        throw new Error("not connected");
      },
      chatTimedOut: false,
      clearChatTimeout: () => {},
      reconnect: IDLE_RECONNECT,
    }),
    [tokenError, username, messages, appendMessage, clearMessages],
  );

  return (
    <AgentContext.Provider value={value}>{children}</AgentContext.Provider>
  );
}

// ── Connected bridge (inside LiveKitRoom context) ─────────────────────────

type BridgeProps = {
  username: string;
  reconnect: LiveKitAgentState["reconnect"];
  children: ReactNode;
};

function AgentBridge({ username, reconnect, children }: BridgeProps) {
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const { state: agentState } = useVoiceAssistant();

  const [stage, setStage] = useState<Stage>("idle");
  const [ttsBackend, setTtsBackend] = useState<TtsBackend | null>(null);
  const [whisperLang, setWhisperLang] = useState<string | null>(null);
  const { messages, setMessages, appendMessage } = usePersistedTranscript(
    username,
  );
  const [lastError, setLastError] = useState<AgentError | null>(null);
  const [isMicPublishing, setIsMicPublishing] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  // Track interim ids per role so streaming transcripts replace in place.
  const interimUserId = useRef<string | null>(null);
  const interimAssistantId = useRef<string | null>(null);

  // Mic lifecycle: track and the level-meter cleanup are kept in refs so
  // pointer-up doesn't race with React's render cycle.
  const publishedTrackRef = useRef<LocalAudioTrack | null>(null);
  const stopLevelMeterRef = useRef<(() => void) | null>(null);
  // `wantsMicRef` mirrors the user's intent across `startMic`'s awaits so a
  // keyup mid-publish can correctly cancel the in-flight start. Without it,
  // a fast tap leaves a zombie track that no one will unpublish.
  const wantsMicRef = useRef(false);

  // §9.3 — 8s response timer for the text-chat path.
  const [chatTimedOut, setChatTimedOut] = useState(false);
  const chatTimerRef = useRef<number | null>(null);

  const clearChatTimer = useCallback(() => {
    if (chatTimerRef.current !== null) {
      window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = null;
    }
  }, []);
  const clearChatTimeout = useCallback(() => {
    clearChatTimer();
    setChatTimedOut(false);
  }, [clearChatTimer]);

  // ── Data channel subscription (§5.1) ───────────────────────────────────
  const handlePacket = useCallback((msg: { payload: Uint8Array }) => {
    let event: PipelineEvent;
    try {
      const text = new TextDecoder().decode(msg.payload);
      event = JSON.parse(text) as PipelineEvent;
    } catch {
      console.warn("[agent] dropped malformed data-channel packet");
      return;
    }

    switch (event.type) {
      case "stage":
        setStage(event.stage);
        return;
      case "meta":
        setTtsBackend(event.tts_backend);
        setWhisperLang(event.whisper_lang);
        return;
      case "error":
        setLastError({
          message: event.message,
          recoverable: event.recoverable,
        });
        return;
      case "transcript": {
        setMessages((prev) =>
          mergeTranscript(prev, event, {
            interimUser: interimUserId,
            interimAssistant: interimAssistantId,
          }),
        );
        // §9.3 — any assistant-final clears the response-wait timer.
        if (event.role === "assistant" && event.final) {
          if (chatTimerRef.current !== null) {
            window.clearTimeout(chatTimerRef.current);
            chatTimerRef.current = null;
          }
          setChatTimedOut(false);
        }
        return;
      }
    }
  }, []);

  useDataChannel(DATA_TOPIC, handlePacket);

  // ── Local message helpers ──────────────────────────────────────────────
  // `appendMessage` comes from the persisted-transcript hook; here we only
  // override `clearMessages` so it also resets the streaming-interim refs.
  const clearMessages = useCallback(() => {
    interimUserId.current = null;
    interimAssistantId.current = null;
    setMessages([]);
  }, [setMessages]);
  const clearError = useCallback(() => setLastError(null), []);

  // ── Pipeline state derivation (§5.2) ───────────────────────────────────
  // "connecting" reflects the *room*-level connection only. Once the user is
  // in the room, we show "Ready" even if no agent has joined yet — the
  // agent's own connecting/initializing states are an internal lifecycle
  // detail, not something the user should wait on. agentState only drives
  // the active-pipeline states: speaking / thinking / transcribing.
  // The user's mic ("listening") wins over agent state — once they release,
  // the agent's thinking/speaking states take over within a frame or two.
  const pipelineState: PipelineState = useMemo(() => {
    if (lastError && !lastError.recoverable) return "error";
    if (
      connectionState === ConnectionState.Connecting ||
      connectionState === ConnectionState.Reconnecting ||
      connectionState === ConnectionState.SignalReconnecting
    ) {
      return "connecting";
    }
    if (connectionState !== ConnectionState.Connected) return "idle";

    if (isMicPublishing) return "listening";
    if (agentState === "speaking") return "speaking";
    if (agentState === "thinking") {
      return stage === "transcribing" ? "transcribing" : "thinking";
    }
    return "idle";
  }, [connectionState, agentState, stage, lastError, isMicPublishing]);

  // ── Text chat (§7, §9.3) ───────────────────────────────────────────────
  const sendText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      // New send wipes any prior timeout state.
      clearChatTimer();
      setChatTimedOut(false);
      try {
        await sendChat(trimmed, room.name);
      } catch (err) {
        setLastError({ message: describeChatError(err), recoverable: true });
        throw err;
      }
      // §9.3 — start the 8s response window once the POST has landed.
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setChatTimedOut(true);
      }, 8000);
    },
    [clearChatTimer, room],
  );

  // ── Mic / PTT (§2.1, §2.4) ─────────────────────────────────────────────
  // The `wantsMicRef` guard is checked between every await — if the user
  // releases (Space/pointer up) mid-startup, we tear down whatever the
  // in-flight start has built so far instead of leaking a zombie track.
  // Returns one of: "ok" | "blocked" | "aborted" (see StartMicResult).
  const startMic = useCallback(async (): Promise<StartMicResult> => {
    if (wantsMicRef.current) {
      console.warn("[mic] startMic blocked: a previous start is still in flight");
      return "blocked";
    }
    wantsMicRef.current = true;

    if (connectionState !== ConnectionState.Connected) {
      wantsMicRef.current = false;
      console.warn(`[mic] startMic blocked: not connected (state=${connectionState})`);
      setLastError({ message: "not connected", recoverable: true });
      return "blocked";
    }

    let track: LocalAudioTrack;
    try {
      track = await createLocalAudioTrack({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    } catch (err) {
      wantsMicRef.current = false;
      const message =
        err instanceof Error ? err.message : "microphone unavailable";
      console.warn(`[mic] startMic blocked: createLocalAudioTrack failed — ${message}`);
      setLastError({ message, recoverable: true });
      return "blocked";
    }

    // User released between `createLocalAudioTrack` and now — drop the
    // track without publishing it.
    if (!wantsMicRef.current) {
      track.stop();
      console.warn("[mic] startMic aborted: user released before publish");
      return "aborted";
    }

    try {
      await room.localParticipant.publishTrack(track, {
        source: Track.Source.Microphone,
      });
    } catch (err) {
      wantsMicRef.current = false;
      track.stop();
      const message = err instanceof Error ? err.message : "publish failed";
      console.warn(`[mic] startMic blocked: publishTrack failed — ${message}`);
      setLastError({ message, recoverable: true });
      return "blocked";
    }

    // User released during `publishTrack` — unpublish what we just sent
    // up so the remote side sees a single brief publish-then-unpublish
    // rather than a stuck track.
    if (!wantsMicRef.current) {
      try {
        await room.localParticipant.unpublishTrack(track, true);
      } catch (err) {
        console.warn("[mic] post-cancel unpublish failed", err);
      }
      console.warn("[mic] startMic aborted: user released during publish");
      return "aborted";
    }

    publishedTrackRef.current = track;
    stopLevelMeterRef.current = attachLevelMeter(track, setMicLevel);
    setIsMicPublishing(true);
    return "ok";
  }, [connectionState, room]);

  const stopMic = useCallback(async () => {
    // Always clear intent first so any in-flight `startMic` aborts.
    wantsMicRef.current = false;

    const track = publishedTrackRef.current;
    publishedTrackRef.current = null;
    stopLevelMeterRef.current?.();
    stopLevelMeterRef.current = null;
    setMicLevel(0);
    setIsMicPublishing(false);
    if (!track) return;
    try {
      await room.localParticipant.unpublishTrack(track, true);
    } catch (err) {
      console.warn("[mic] unpublish failed", err);
    }
  }, [room]);

  // Tear down any in-flight mic + chat timer when this bridge unmounts
  // (e.g., the user disconnects or the component tree resets).
  useEffect(() => {
    return () => {
      wantsMicRef.current = false;
      stopLevelMeterRef.current?.();
      stopLevelMeterRef.current = null;
      const track = publishedTrackRef.current;
      publishedTrackRef.current = null;
      if (track) {
        try {
          track.stop();
        } catch {
          // ignore — track may already be ended
        }
      }
      if (chatTimerRef.current !== null) {
        window.clearTimeout(chatTimerRef.current);
        chatTimerRef.current = null;
      }
    };
  }, []);

  const value: LiveKitAgentState = useMemo(
    () => ({
      connectionState,
      pipelineState,
      username,
      roomName: room.name ?? null,
      ttsBackend,
      whisperLang,
      messages,
      appendMessage,
      clearMessages,
      lastError,
      clearError,
      isMicPublishing,
      micLevel,
      startMic,
      stopMic,
      sendText,
      chatTimedOut,
      clearChatTimeout,
      reconnect,
    }),
    [
      connectionState,
      pipelineState,
      username,
      room,
      ttsBackend,
      whisperLang,
      messages,
      appendMessage,
      clearMessages,
      lastError,
      clearError,
      isMicPublishing,
      micLevel,
      startMic,
      stopMic,
      sendText,
      chatTimedOut,
      clearChatTimeout,
      reconnect,
    ],
  );

  return (
    <AgentContext.Provider value={value}>{children}</AgentContext.Provider>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────

function describeChatError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) {
      const body = err.body as { retry_after_ms?: number } | null;
      const ms = body?.retry_after_ms ?? 1000;
      const seconds = Math.max(1, Math.ceil(ms / 1000));
      return `Sending too fast — try again in ${seconds}s.`;
    }
    if (
      err.body &&
      typeof err.body === "object" &&
      "message" in err.body &&
      typeof (err.body as { message?: unknown }).message === "string"
    ) {
      return (err.body as { message: string }).message;
    }
    return `Chat request failed (${err.status}).`;
  }
  if (err instanceof Error) return err.message;
  return "Chat request failed.";
}

type InterimRefs = {
  interimUser: { current: string | null };
  interimAssistant: { current: string | null };
};

function mergeTranscript(
  prev: TranscriptMessage[],
  event: Extract<PipelineEvent, { type: "transcript" }>,
  refs: InterimRefs,
): TranscriptMessage[] {
  const ref = event.role === "user" ? refs.interimUser : refs.interimAssistant;

  if (ref.current) {
    const idx = prev.findIndex((m) => m.id === ref.current);
    if (idx >= 0) {
      const updated = prev.slice();
      updated[idx] = {
        ...updated[idx],
        text: event.text,
        final: event.final,
      };
      if (event.final) ref.current = null;
      return updated;
    }
    // Interim id was stale — drop it.
    ref.current = null;
  }

  const id = crypto.randomUUID();
  if (!event.final) ref.current = id;
  return [
    ...prev,
    {
      id,
      role: event.role,
      text: event.text,
      final: event.final,
      timestamp: Date.now(),
    },
  ];
}

// RMS level meter built on the raw MediaStreamTrack — used for the mic
// button's pulsing ring (§2.3). The factor of 4 makes normal speech land
// in the upper half of the 0..1 range without clipping silence to nonzero.
function attachLevelMeter(
  track: LocalAudioTrack,
  onLevel: (level: number) => void,
): () => void {
  const mediaStreamTrack = track.mediaStreamTrack;
  if (!mediaStreamTrack) return () => {};

  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(
    new MediaStream([mediaStreamTrack]),
  );
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.6;
  source.connect(analyser);

  const buffer = new Uint8Array(analyser.fftSize);
  let alive = true;
  let raf = 0;

  const tick = () => {
    if (!alive) return;
    analyser.getByteTimeDomainData(buffer);
    let sumSq = 0;
    for (let i = 0; i < buffer.length; i++) {
      const v = (buffer[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / buffer.length);
    onLevel(Math.min(1, rms * 4));
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    try {
      source.disconnect();
    } catch {
      // ignore
    }
    void ctx.close().catch(() => {
      // ignore — context may already be closed
    });
  };
}
