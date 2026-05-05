// sessionStorage-backed transcript (CLAUDE.md §3, §12).
//
// Messages are keyed by username so a refresh restores the right tab's
// conversation. Storage is the source of truth: on mount or scope change we
// hydrate from it, and only writes that originate from the consumer's setter
// flow back to disk — so hydration itself never overwrites stored data.
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { Role, TranscriptMessage } from "@/lib/types";

const KEY_PREFIX = "taco.transcript.";

export type PersistedTranscript = {
  messages: TranscriptMessage[];
  setMessages: Dispatch<SetStateAction<TranscriptMessage[]>>;
  appendMessage: (msg: Omit<TranscriptMessage, "id" | "timestamp">) => void;
  clearMessages: () => void;
};

export function usePersistedTranscript(
  scope: string | null,
): PersistedTranscript {
  const [messages, setMessagesState] = useState<TranscriptMessage[]>(() =>
    scope ? readFromStorage(KEY_PREFIX + scope) : [],
  );

  // Distinguishes hydration writes from consumer-driven writes. Set false on
  // every (re)hydration; flipped true by `setMessages`/`appendMessage`/etc.
  const dirtyRef = useRef(false);

  // Re-hydrate when the scope changes after mount.
  useEffect(() => {
    dirtyRef.current = false;
    setMessagesState(scope ? readFromStorage(KEY_PREFIX + scope) : []);
  }, [scope]);

  // Persist on changes — but only when the change came from the consumer.
  useEffect(() => {
    if (!scope) return;
    if (!dirtyRef.current) return;
    try {
      sessionStorage.setItem(
        KEY_PREFIX + scope,
        JSON.stringify(messages),
      );
    } catch {
      // Storage may be disabled or full — silent drop is fine; the in-memory
      // transcript continues working.
    }
  }, [scope, messages]);

  const setMessages = useCallback<
    Dispatch<SetStateAction<TranscriptMessage[]>>
  >((updater) => {
    dirtyRef.current = true;
    setMessagesState(updater);
  }, []);

  const appendMessage = useCallback(
    (msg: Omit<TranscriptMessage, "id" | "timestamp">) => {
      setMessages((prev) => [
        ...prev,
        { ...msg, id: crypto.randomUUID(), timestamp: Date.now() },
      ]);
    },
    [setMessages],
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, [setMessages]);

  return { messages, setMessages, appendMessage, clearMessages };
}

// ── Storage helpers ───────────────────────────────────────────────────────

function readFromStorage(key: string): TranscriptMessage[] {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTranscriptMessage);
  } catch {
    return [];
  }
}

function isTranscriptMessage(value: unknown): value is TranscriptMessage {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === "string" &&
    isRole(m.role) &&
    typeof m.text === "string" &&
    typeof m.final === "boolean" &&
    typeof m.timestamp === "number"
  );
}

function isRole(value: unknown): value is Role {
  return value === "user" || value === "assistant";
}
