// Section-scoped error boundary (CLAUDE.md §9.1).
// Each major UI region wraps its tree so one crash doesn't blank the page.
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

type FallbackProps = {
  error: Error;
  reset: () => void;
};

type Props = {
  children: ReactNode;
  fallback?: (props: FallbackProps) => ReactNode;
  onError?: (error: Error, info: ErrorInfo) => void;
};

type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info);
    console.error("ErrorBoundary caught:", error, info);
  }

  reset = (): void => this.setState({ error: null });

  render(): ReactNode {
    const { error } = this.state;
    if (error) {
      if (this.props.fallback) {
        return this.props.fallback({ error, reset: this.reset });
      }
      return <DefaultFallback error={error} reset={this.reset} />;
    }
    return this.props.children;
  }
}

function DefaultFallback({ error, reset }: FallbackProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 rounded-2xl bg-status-error/5 p-4 text-center text-sm text-status-error"
    >
      <AlertTriangle className="h-5 w-5" />
      <p className="font-medium">Something went wrong here.</p>
      <p className="text-xs opacity-80">{error.message}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-2 inline-flex items-center gap-1 rounded-md bg-status-error/10 px-3 py-1 text-xs hover:bg-status-error/20"
      >
        <RotateCcw className="h-3 w-3" />
        Retry
      </button>
    </div>
  );
}
