import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

/** A part of the portal could not be downloaded: a newer version was published while this page was open (or no connection). */
const isMissingPart = (e: Error | null): boolean => /dynamically imported module|importing a module script failed|error loading dynamically|unable to preload/i.test(e?.message || '');

/** Loads the new version by itself: online only, and not again within a minute (never a reload loop). */
const RELOAD_KEY = 'crm_pos_version_reload';
const canReload = (): boolean => {
  try { return navigator.onLine !== false && Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) > 60_000; } catch { return false; }
};

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  updating: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    updating: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, updating: isMissingPart(error) && canReload() };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled application error:', error, errorInfo);
    if (!this.state.updating) return;
    try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { this.setState({ updating: false }); return; }
    window.location.reload();
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.fallback) {
        return this.fallback;
      }
      if (this.state.updating) {
        return <div role="status" className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600 font-sans">Updating to the latest version…</div>;
      }
      const missing = isMissingPart(this.state.error);
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#002f49]">{missing ? 'Please reload the portal' : 'Something went wrong'}</h2>
              <p className="text-xs text-slate-500 mt-1">
                {missing
                  ? 'A part of the portal could not be loaded. Please check your internet connection, then reload.'
                  : 'The application encountered an unexpected error. Refreshing the session will safely restore normal operation.'}
              </p>
              {!missing && this.state.error?.message && (
                <div className="mt-3 p-2.5 bg-slate-100 rounded-xl text-left font-mono text-[11px] text-slate-700 border border-slate-200 break-words max-h-24 overflow-y-auto">
                  {this.state.error.message}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-[#004953] hover:bg-[#003b43] text-white shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Application</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }

  private get fallback(): ReactNode {
    return this.props.fallback;
  }
}
