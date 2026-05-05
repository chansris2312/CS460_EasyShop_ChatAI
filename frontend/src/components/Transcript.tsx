// Conversation list (CLAUDE.md §2.1, §2.3).
// User bubbles right-aligned, assistant bubbles left-aligned.
// Auto-scrolls to the newest message on update.
import { useEffect, useRef } from "react";

import type { TranscriptMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  messages: TranscriptMessage[];
};

const STAGGER_MS = 50;
const STAGGER_CAP_MS = 400;

export function Transcript({ messages }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Anything with a timestamp at-or-before mount is part of the hydrated
  // batch; only those bubbles stagger their fade-in. Live appends animate
  // immediately so the response feels responsive.
  const mountedAtRef = useRef(Date.now());
  // First scroll snaps; subsequent scrolls glide.
  const firstScrollRef = useRef(true);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: firstScrollRef.current ? "auto" : "smooth",
    });
    firstScrollRef.current = false;
  }, [messages]);

  return (
    <div className="flex w-full flex-col">
      <div className="my-2 flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-black/10" />
        <span>transcript</span>
        <span className="h-px flex-1 bg-black/10" />
      </div>

      <div
        ref={scrollerRef}
        className="flex max-h-72 flex-col gap-2 overflow-y-auto px-1 py-2"
      >
        {messages.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Hold the mic or type below to start.
          </p>
        ) : (
          messages.map((m, i) => {
            const isHydrated = m.timestamp <= mountedAtRef.current;
            const delay = isHydrated
              ? Math.min(i * STAGGER_MS, STAGGER_CAP_MS)
              : 0;
            return (
              <div
                key={m.id}
                style={{ animationDelay: `${delay}ms` }}
                className={cn(
                  "soft-enter flex",
                  m.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3 py-2 text-sm transition-opacity duration-300",
                    m.role === "user"
                      ? "bg-brand text-white"
                      : "bg-surface-soft text-primary",
                    !m.final && "opacity-60",
                  )}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
