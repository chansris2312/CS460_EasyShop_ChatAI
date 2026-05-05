// Top-of-screen banner shown only while the reconnect loop is active
// (CLAUDE.md §2.1, §8). Esc dismisses (handled by the keyboard hook).
import { AlertTriangle, Loader2, X } from "lucide-react";

type Props = {
  attempt: number;
  maxAttempts: number;
  secondsUntilNext: number;
  exhausted: boolean;
  onCancel: () => void;
};

export function ReconnectBanner({
  attempt,
  maxAttempts,
  secondsUntilNext,
  exhausted,
  onCancel,
}: Props) {
  if (exhausted) {
    return (
      <div
        role="alert"
        className="slide-down fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-3 bg-status-error/10 px-4 py-2 text-sm text-status-error backdrop-blur-sm"
      >
        <AlertTriangle className="h-4 w-4" />
        <span>Connection lost. Refresh to retry.</span>
      </div>
    );
  }

  // attempt is the count of *fired* attempts. Display 1-indexed and bound by
  // maxAttempts so we always show "1/5" on the first wait, never "0/5".
  const displayAttempt = Math.min(maxAttempts, attempt + 1);

  return (
    <div
      role="alert"
      className="slide-down fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-3 bg-status-error/10 px-4 py-2 text-sm text-status-error backdrop-blur-sm"
    >
      <Loader2 className="h-4 w-4 animate-spin" />
      <span>
        Reconnecting (attempt {displayAttempt}/{maxAttempts}) — next try in{" "}
        {secondsUntilNext}s
      </span>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel reconnect"
        className="rounded-md p-1 hover:bg-status-error/10"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
