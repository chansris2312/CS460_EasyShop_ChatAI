// Global keyboard shortcuts (CLAUDE.md §2.4, §3).
//
// - Space (hold)  → onPushToTalkStart / onPushToTalkEnd
//                   Suppressed while focus is on a text input/textarea or
//                   contenteditable, so typing a space in the chat box
//                   doesn't trigger the mic.
// - Escape        → onEscape (caller decides: cancel reconnect, release mic,
//                   dismiss the timeout alert, etc.)
//
// Enter (send) is handled inline by `TextInput` since it only matters when
// that input has focus.
import { useEffect, useRef } from "react";

type Options = {
  onPushToTalkStart: () => void;
  onPushToTalkEnd: () => void;
  onEscape: () => void;
  enabled?: boolean;
};

export function useKeyboardShortcuts({
  onPushToTalkStart,
  onPushToTalkEnd,
  onEscape,
  enabled = true,
}: Options): void {
  // Stash callbacks in refs so updating them doesn't tear down the listeners
  // and miss a keyup mid-hold.
  const startRef = useRef(onPushToTalkStart);
  const endRef = useRef(onPushToTalkEnd);
  const escRef = useRef(onEscape);

  useEffect(() => {
    startRef.current = onPushToTalkStart;
  }, [onPushToTalkStart]);
  useEffect(() => {
    endRef.current = onPushToTalkEnd;
  }, [onPushToTalkEnd]);
  useEffect(() => {
    escRef.current = onEscape;
  }, [onEscape]);

  // Tracks whether we've fired a `start` whose matching `end` is still owed.
  const spaceDownRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        if (isTypingTarget(e.target)) return;
        // Prevent the page from scrolling while held.
        e.preventDefault();
        if (e.repeat || spaceDownRef.current) return;
        spaceDownRef.current = true;
        startRef.current();
        return;
      }
      if (e.key === "Escape") {
        // Don't preventDefault — let inputs blur naturally on Esc.
        escRef.current();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (!spaceDownRef.current) return;
      spaceDownRef.current = false;
      e.preventDefault();
      endRef.current();
    };

    // If the window loses focus while Space is held (alt-tab, devtools focus,
    // etc.) the keyup never arrives — release the mic defensively.
    const handleBlur = () => {
      if (!spaceDownRef.current) return;
      spaceDownRef.current = false;
      endRef.current();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [enabled]);
}
