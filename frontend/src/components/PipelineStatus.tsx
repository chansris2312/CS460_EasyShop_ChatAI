// Always-visible pipeline status pill (CLAUDE.md §2.1, §2.2).
// All 7 PipelineState values map here; transitions are color-only (300ms).
import {
  AlertTriangle,
  AudioLines,
  Circle,
  Loader2,
  Mic,
  Sparkles,
  Volume2,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";

import type { PipelineState } from "@/lib/types";
import { cn } from "@/lib/utils";

type Meta = {
  label: string;
  text: string;
  bg: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  pulse?: boolean;
  spin?: boolean;
};

const META: Record<PipelineState, Meta> = {
  idle: {
    label: "Ready",
    text: "text-status-idle",
    bg: "bg-status-idle/10",
    icon: Circle,
  },
  connecting: {
    label: "Connecting…",
    text: "text-status-speaking",
    bg: "bg-status-speaking/10",
    icon: Loader2,
    spin: true,
  },
  listening: {
    label: "Listening…",
    text: "text-status-listening",
    bg: "bg-status-listening/10",
    icon: Mic,
    pulse: true,
  },
  transcribing: {
    label: "Transcribing…",
    text: "text-status-thinking",
    bg: "bg-status-thinking/10",
    icon: AudioLines,
  },
  thinking: {
    label: "Thinking…",
    text: "text-status-thinking",
    bg: "bg-status-thinking/10",
    icon: Sparkles,
  },
  speaking: {
    label: "Speaking…",
    text: "text-status-speaking",
    bg: "bg-status-speaking/10",
    icon: Volume2,
    pulse: true,
  },
  error: {
    label: "Something went wrong — retrying",
    text: "text-status-error",
    bg: "bg-status-error/10",
    icon: AlertTriangle,
  },
};

type Props = {
  state: PipelineState;
};

export function PipelineStatus({ state }: Props) {
  const meta = META[state];
  const Icon = meta.icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "status-shift inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-300",
        meta.bg,
        meta.text,
      )}
    >
      <Icon
        className={cn(
          "h-4 w-4",
          meta.spin && "animate-spin",
          meta.pulse && "voice-pulse",
        )}
      />
      <span>{meta.label}</span>
    </div>
  );
}
