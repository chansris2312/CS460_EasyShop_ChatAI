// App header: name + connection status dot (CLAUDE.md §2, §2.3).
// Dot pulses only while in the `listening` state.
import type { PipelineState, TtsBackend } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  state: PipelineState;
  ttsBackend?: TtsBackend;
};

const DOT_COLOR: Record<PipelineState, string> = {
  idle: "bg-status-idle",
  connecting: "bg-status-speaking",
  listening: "bg-status-listening",
  transcribing: "bg-status-thinking",
  thinking: "bg-status-thinking",
  speaking: "bg-status-speaking",
  error: "bg-status-error",
};

export function Header({ state, ttsBackend }: Props) {
  return (
    <header className="flex flex-col items-center gap-1 pb-4">
      <h1 className="text-xl font-semibold tracking-tight text-primary">
        Taco AI
      </h1>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span
          aria-hidden
          className={cn(
            "inline-block h-2 w-2 rounded-full transition-colors duration-300",
            DOT_COLOR[state],
            state === "listening" && "animate-pulse",
          )}
        />
        <span>{state}</span>
      </div>
      {ttsBackend === "pyttsx3" && (
        <span className="mt-1 rounded-full bg-status-error/10 px-2 py-0.5 text-[10px] font-medium text-status-error">
          Voice: fallback mode
        </span>
      )}
    </header>
  );
}
