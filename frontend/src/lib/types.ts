// Wire-format types — kept in sync with agent/utils/transcript.py (§5.1).

export const DATA_TOPIC = "taco.pipeline";

export type Stage = "transcribing" | "thinking" | "speaking" | "idle";
export type Role = "user" | "assistant";
export type TtsBackend = "omnivoice" | "pyttsx3";

export type PipelineEvent =
  | { type: "stage"; stage: Stage }
  | { type: "transcript"; role: Role; text: string; final: boolean }
  | { type: "error"; message: string; recoverable: boolean }
  | { type: "meta"; tts_backend: TtsBackend; whisper_lang: string };

// UI-side derived state (§2.2). Wider than `Stage` because it includes
// LiveKit's connection-level states ("connecting", "listening", "error")
// that don't appear in the agent's stage events.
export type PipelineState =
  | "idle"
  | "connecting"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "error";

export type TranscriptMessage = {
  id: string;
  role: Role;
  text: string;
  final: boolean;
  timestamp: number;
};

export type ConnectionInfo = {
  token: string;
  url: string;
  room: string;
};
