// Reconnect backoff machinery (CLAUDE.md §3, §8).
//
// Drives a fixed-schedule retry loop on top of LiveKit's room. While
// `enabled` is true and the attempt budget hasn't been spent, the hook
// schedules an `onAttempt` callback per the backoff table; consumers wire
// that callback to whatever actually retries the connection (in our case,
// bumping a `key` on `<LiveKitRoom>` to force a fresh mount).
//
// When `enabled` flips back to false (i.e., the connection is restored),
// state resets so a future drop starts over from attempt 0.
import { useCallback, useEffect, useRef, useState } from "react";

const BACKOFF_SECONDS = [2, 4, 8, 16, 30] as const;
const MAX_ATTEMPTS = BACKOFF_SECONDS.length;

export type UseReconnectProps = {
  enabled: boolean;
  onAttempt: () => void;
};

export type ReconnectState = {
  attempt: number;
  maxAttempts: number;
  secondsUntilNext: number;
  isExhausted: boolean;
  cancelled: boolean;
  cancel: () => void;
};

export function useReconnect({
  enabled,
  onAttempt,
}: UseReconnectProps): ReconnectState {
  const [attempt, setAttempt] = useState(0);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);
  const [cancelled, setCancelled] = useState(false);

  // Keep the latest callback in a ref so the timer fires the current one
  // without forcing the timer effect to restart on every parent render.
  const onAttemptRef = useRef(onAttempt);
  useEffect(() => {
    onAttemptRef.current = onAttempt;
  }, [onAttempt]);

  const isExhausted = attempt >= MAX_ATTEMPTS;

  // Reset whenever the consumer disables us (i.e., the connection was
  // restored or torn down).
  useEffect(() => {
    if (!enabled) {
      setAttempt(0);
      setSecondsUntilNext(0);
      setCancelled(false);
    }
  }, [enabled]);

  // One scheduling cycle per (enabled, attempt) pair: arm the next attempt
  // with the appropriate backoff and tick a countdown for the banner.
  useEffect(() => {
    if (!enabled || cancelled || isExhausted) {
      setSecondsUntilNext(0);
      return;
    }

    const delay = BACKOFF_SECONDS[attempt] ?? BACKOFF_SECONDS[MAX_ATTEMPTS - 1];
    setSecondsUntilNext(delay);

    const tickId = window.setInterval(() => {
      setSecondsUntilNext((s) => Math.max(0, s - 1));
    }, 1000);

    const fireId = window.setTimeout(() => {
      window.clearInterval(tickId);
      setSecondsUntilNext(0);
      setAttempt((a) => a + 1);
      onAttemptRef.current();
    }, delay * 1000);

    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(fireId);
    };
  }, [enabled, cancelled, attempt, isExhausted]);

  const cancel = useCallback(() => setCancelled(true), []);

  return {
    attempt,
    maxAttempts: MAX_ATTEMPTS,
    secondsUntilNext,
    isExhausted,
    cancelled,
    cancel,
  };
}
