// Username prompt shown on first load (CLAUDE.md §2.1, §12).
// No <form> tag per §13 — submission is wired through onClick / onKeyDown.
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onConnect: (username: string) => void;
};

export function ConnectModal({ open, onConnect }: Props) {
  const [username, setUsername] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const trimmed = username.trim();
  const canSubmit = trimmed.length > 0;

  const submit = () => {
    if (canSubmit) onConnect(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
    >
      <div className="soft-enter w-[min(90vw,360px)] rounded-2xl bg-surface-raised p-6 app-shell-shadow">
        <h2 id="connect-title" className="text-lg font-semibold text-primary">
          Welcome to Taco AI
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick a name to identify your session.
        </p>

        <input
          ref={inputRef}
          id="taco-username"
          name="username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="Your name"
          maxLength={32}
          className="mt-4 w-full rounded-lg border border-black/10 bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
        />

        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          className={cn(
            "mt-4 w-full rounded-lg px-4 py-2 text-sm font-medium text-white transition",
            canSubmit
              ? "bg-brand hover:opacity-90 active:scale-[0.98]"
              : "cursor-not-allowed bg-brand/40",
          )}
        >
          Connect
        </button>
      </div>
    </div>
  );
}
