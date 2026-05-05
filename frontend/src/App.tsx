// Main screen — composes the six core components (CLAUDE.md §2, §3).
//
// Backed by `useLiveKitAgent`: pipeline state, transcript, TTS-backend
// metadata, and the §9.3 chat-timeout flag all come from the hook.
import { AlertTriangle, X } from "lucide-react";
import { useState } from "react";

import { ConnectModal } from "@/components/ConnectModal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Header } from "@/components/Header";
import { MicButton } from "@/components/MicButton";
import { PipelineStatus } from "@/components/PipelineStatus";
import { ReconnectBanner } from "@/components/ReconnectBanner";
import { TextInput } from "@/components/TextInput";
import { Transcript } from "@/components/Transcript";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import {
  ConnectionProvider,
  useLiveKitAgent,
} from "@/hooks/useLiveKitAgent";

export function App() {
  const [username, setUsername] = useState<string | null>(null);

  return (
    <>
      <ConnectModal open={username === null} onConnect={setUsername} />
      <ConnectionProvider username={username}>
        <Screen connected={username !== null} />
      </ConnectionProvider>
    </>
  );
}

function Screen({ connected }: { connected: boolean }) {
  const {
    pipelineState,
    ttsBackend,
    messages,
    appendMessage,
    micLevel,
    startMic,
    stopMic,
    sendText,
    chatTimedOut,
    clearChatTimeout,
    lastError,
    clearError,
    reconnect,
  } = useLiveKitAgent();

  const [isHolding, setIsHolding] = useState(false);
  // Briefly turn the mic button red when a press was received but the mic
  // couldn't start (no connection, mic permission denied, publish failed,
  // or another start was already in flight). 200ms is short enough to feel
  // like a flash, long enough to register peripherally.
  const [micFailFlash, setMicFailFlash] = useState(false);

  const handlePressStart = () => {
    if (pipelineState === "connecting" || isHolding) return;
    setIsHolding(true);
    startMic().then((result) => {
      if (result === "blocked") {
        // Drop the visual "held" state so the button doesn't pretend to be
        // listening while no audio is actually being captured.
        setIsHolding(false);
        setMicFailFlash(true);
        window.setTimeout(() => setMicFailFlash(false), 200);
      }
    });
  };
  const handlePressEnd = () => {
    if (!isHolding) return;
    setIsHolding(false);
    void stopMic();
  };

  // Keyboard shortcuts (§2.4).
  useKeyboardShortcuts({
    enabled: connected,
    onPushToTalkStart: handlePressStart,
    onPushToTalkEnd: handlePressEnd,
    onEscape: () => {
      // Esc has a priority order: cancel an active reconnect first; otherwise
      // release the mic if it's held; otherwise dismiss visible alerts.
      if (reconnect.isReconnecting) {
        reconnect.cancel();
        return;
      }
      if (isHolding) {
        handlePressEnd();
        return;
      }
      if (chatTimedOut) clearChatTimeout();
      if (lastError) clearError();
    },
  });

  const handleSendText = async (text: string) => {
    appendMessage({ role: "user", text, final: true });
    try {
      await sendText(text);
    } catch (err) {
      console.error("sendText failed:", err);
    }
  };

  const inputBusy =
    pipelineState === "thinking" ||
    pipelineState === "speaking" ||
    pipelineState === "transcribing";

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      {reconnect.isReconnecting && (
        <ReconnectBanner
          attempt={reconnect.attempt}
          maxAttempts={reconnect.maxAttempts}
          secondsUntilNext={reconnect.secondsUntilNext}
          exhausted={reconnect.isExhausted}
          onCancel={reconnect.cancel}
        />
      )}
      <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-3xl bg-surface-soft/50 p-6 app-shell-shadow">
        <ErrorBoundary>
          <Header
            state={pipelineState}
            ttsBackend={ttsBackend ?? undefined}
          />
        </ErrorBoundary>

        <ErrorBoundary>
          <MicButton
            state={pipelineState}
            isHolding={isHolding}
            level={micLevel}
            failFlash={micFailFlash}
            onPressStart={handlePressStart}
            onPressEnd={handlePressEnd}
            disabled={pipelineState === "connecting"}
          />
        </ErrorBoundary>

        <ErrorBoundary>
          <PipelineStatus state={pipelineState} />
        </ErrorBoundary>

        {lastError && (
          <div
            role="alert"
            className="soft-enter flex w-full items-start gap-2 rounded-lg bg-status-error/10 px-3 py-2 text-xs text-status-error"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            <span className="flex-1 break-words">{lastError.message}</span>
            <button
              type="button"
              onClick={clearError}
              aria-label="Dismiss error"
              className="opacity-60 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <ErrorBoundary>
          <div className="flex w-full flex-col gap-2">
            <TextInput disabled={inputBusy} onSend={handleSendText} />
            {chatTimedOut && (
              <div
                role="alert"
                className="soft-enter flex items-center gap-2 rounded-lg bg-status-error/10 px-3 py-2 text-xs text-status-error"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>No response received. Try again.</span>
                <button
                  type="button"
                  onClick={clearChatTimeout}
                  aria-label="Dismiss"
                  className="ml-auto opacity-60 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </ErrorBoundary>

        <ErrorBoundary>
          <Transcript messages={messages} />
        </ErrorBoundary>
      </div>
    </main>
  );
}
