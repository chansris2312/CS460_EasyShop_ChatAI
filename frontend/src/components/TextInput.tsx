// Text input + send button (CLAUDE.md §2.1, §2.4, §13).
// No <form> per §13: Enter is handled via onKeyDown.
import { Send } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

type Props = {
  disabled?: boolean;
  onSend: (text: string) => void;
};

export function TextInput({ disabled, onSend }: Props) {
  const [value, setValue] = useState("");

  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(trimmed);
    setValue("");
  };

  return (
    <div className="flex w-full items-center gap-2 rounded-2xl bg-surface-raised p-2 app-shell-shadow">
      <input
        id="taco-message"
        name="message"
        type="text"
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        disabled={disabled}
        placeholder={disabled ? "Wait for the AI to finish…" : "Type a message…"}
        className="flex-1 bg-transparent px-3 py-2 text-sm text-primary outline-none placeholder:text-muted-foreground disabled:opacity-60"
      />
      <button
        type="button"
        onClick={submit}
        disabled={!canSend}
        aria-label="Send message"
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-xl transition",
          canSend
            ? "bg-brand text-white hover:opacity-90 active:scale-95"
            : "cursor-not-allowed bg-brand/30 text-white/70",
        )}
      >
        <Send className="h-4 w-4" />
      </button>
    </div>
  );
}
