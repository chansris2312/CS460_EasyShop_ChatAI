// Push-to-talk mic button (CLAUDE.md §2.1, §2.3).
// Skeleton stage: visual + pointer/keyboard handlers wired through props.
// The actual mic-track publishing lands in step 10 with useLiveKitAgent.
import { Mic } from "lucide-react";

import type { PipelineState } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  state: PipelineState;
  isHolding: boolean;
  level?: number; // 0..1 mic level for ring intensity
  // Brief 200ms red flash when a press was received but the mic couldn't
  // start (driven from App.tsx based on startMic's "blocked" result). The
  // parent owns the timer; we just render red when this is true.
  failFlash?: boolean;
  onPressStart: () => void;
  onPressEnd: () => void;
  disabled?: boolean;
};

export function MicButton({
  state,
  isHolding,
  level = 0,
  failFlash = false,
  onPressStart,
  onPressEnd,
  disabled,
}: Props) {
  const speaking = state === "speaking";
  const listening = state === "listening" || isHolding;

  const ringIntensity = Math.max(0.2, Math.min(1, level));

  return (
    <button
      type="button"
      aria-label="Hold to talk"
      aria-pressed={isHolding}
      disabled={disabled}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        onPressStart();
      }}
      onPointerUp={(e) => {
        // Pointer capture guarantees this fires on the captured element
        // even if the cursor has drifted outside the (scaled) hitbox, so
        // it's the canonical release signal — `pointerleave` is not used.
        e.currentTarget.releasePointerCapture(e.pointerId);
        onPressEnd();
      }}
      onPointerCancel={onPressEnd}
      onLostPointerCapture={onPressEnd}
      className={cn(
        "relative flex h-32 w-32 items-center justify-center rounded-full text-white transition-all",
        "mic-shadow active:scale-95",
        // failFlash wins over every other state — the user's press was
        // received but blocked, and that signal needs to read at a glance.
        failFlash
          ? "bg-status-error"
          : listening
            ? "bg-status-listening"
            : speaking
              ? "bg-voice-ember voice-pulse"
              : "bg-brand",
        disabled && "cursor-not-allowed opacity-50",
      )}
      style={
        listening
          ? {
              boxShadow: `0 0 0 ${4 + ringIntensity * 16}px oklch(0.66 0.18 145 / ${0.18 * ringIntensity})`,
            }
          : undefined
      }
    >
      <Mic className="h-12 w-12" strokeWidth={1.75} />
    </button>
  );
}
