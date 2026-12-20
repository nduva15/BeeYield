import { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

const CHUNK_RELOAD_KEY = "beeyield_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

const CHUNK_ERROR_PATTERNS = [
  "dynamically imported module",
  "importing a module script failed",
  "loading chunk",
  "loading css chunk",
  "chunkloaderror",
  "failed to fetch",
  "mime type",
  "module script",
];

export function isChunkLoadError(error?: unknown): boolean {
  const msg = String(error instanceof Error ? error.message : error ?? "").toLowerCase();
  const name = error instanceof Error ? error.name.toLowerCase() : "";
  return CHUNK_ERROR_PATTERNS.some((pat) => msg.includes(pat) || name.includes(pat));
}

export function triggerFreshChunkReload(tabHint?: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
    if (now - last < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    const nextUrl = new URL(window.location.href);
    if (tabHint) {
      nextUrl.searchParams.set("tab", tabHint);
    }
    nextUrl.searchParams.set("_v", String(now));
    window.location.replace(nextUrl.toString());
    return true;
  } catch {
    return false;
  }
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  resetKey?: string | number;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: undefined });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (isChunkLoadError(error) && triggerFreshChunkReload()) {
      return;
    }
    console.error("Uncaught error in dashboard component:", error, errorInfo);
  }

  private handleTryAgain = () => {
    if (isChunkLoadError(this.state.error) && triggerFreshChunkReload()) {
      return;
    }
    this.props.onReset?.();
    this.setState({ hasError: false, error: undefined });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      
      return (
        <div className="flex flex-col items-center justify-center p-8 m-4 rounded-xl border border-destructive/20 bg-destructive/5 text-center animate-fade-in">
          <AlertTriangle className="w-12 h-12 text-destructive mb-4" />
          <h2 className="text-xl font-sans font-bold text-foreground mb-2">Something went wrong</h2>
          <p className="text-muted-foreground text-sm max-w-md mb-6">
            The optimization engine encountered an unexpected error while rendering this view.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={this.handleTryAgain}
              className="px-4 py-2 bg-muted hover:bg-muted/80 rounded-lg text-sm font-medium transition-colors"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-primary text-primary-foreground hover:opacity-90 rounded-lg text-sm font-medium transition-opacity"
            >
              Reload Page
            </button>
          </div>
          {this.state.error && (
            <pre className="mt-6 p-4 bg-background border border-border rounded-lg text-xs text-muted-foreground text-left overflow-auto max-w-full max-h-[150px]">
              {this.state.error.message}
            </pre>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
