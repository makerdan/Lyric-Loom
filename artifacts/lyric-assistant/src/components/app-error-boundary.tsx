import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "wouter";

interface Props {
  children: ReactNode;
  /** When provided, called with a reset callback so the fallback UI can
   *  trigger an in-place retry without navigating away or reloading.
   *  Use for per-route boundaries where an inline error is more appropriate. */
  fallback?: (reset: () => void) => ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback(this.handleReset);
      }

      return (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-background px-4 text-center">
          <div className="flex items-center gap-2">
            <img
              src={`${import.meta.env.BASE_URL}lyre-icon.png`}
              alt="Lyric Loom"
              className="w-10 h-10 object-contain"
            />
            <span className="font-bold tracking-tight text-2xl text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              Lyric Loom
            </span>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <svg
              className="h-6 w-6 text-destructive"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
              />
            </svg>
          </div>
          <div className="max-w-sm">
            <h1 className="text-lg font-semibold text-foreground select-text">
              Something went wrong
            </h1>
            <p className="mt-1 text-sm text-muted-foreground select-text">
              An unexpected error occurred. Reload the page to get back on track.
            </p>
          </div>
          <button
            onClick={this.handleReload}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Reload page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

/** Inline fallback shown when a single route crashes.
 *  The rest of the app (sidebar, nav) remains usable — only the page content is replaced. */
export function RouteErrorFallback({ onReset }: { onReset?: () => void }) {
  const [, navigate] = useLocation();

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
      <img
        src={`${import.meta.env.BASE_URL}lyre-icon.png`}
        alt="Lyric Loom"
        className="w-8 h-8 object-contain"
      />
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
        <svg
          className="h-5 w-5 text-destructive"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
          />
        </svg>
      </div>
      <div className="max-w-xs">
        <h2 className="text-base font-semibold text-foreground select-text">
          This page encountered an error
        </h2>
        <p className="mt-1 text-sm text-muted-foreground select-text">
          Something went wrong loading this page. Try again, or go back to Studio.
        </p>
      </div>
      <div className="flex items-center gap-3">
        {onReset && (
          <button
            onClick={onReset}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Try again
          </button>
        )}
        <button
          onClick={() => navigate("/studio")}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Go to Studio
        </button>
        <button
          onClick={() => window.location.reload()}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Reload page
        </button>
      </div>
    </div>
  );
}
