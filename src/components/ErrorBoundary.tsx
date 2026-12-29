import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
  label?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function sanitizeErrorMessage(raw: string): string {
  // Never expose auth tokens, passwords, or long private payloads inside UI fallback text
  const cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-key]')
    .slice(0, 240);
  return cleaned || 'An unexpected interruption occurred.';
}

async function clearAppCachesOnly(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // Non-fatal; never touch IndexedDB (Firestore/Auth persistence)
  }
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error?.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(displayMsg) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        displayMsg = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'op'} ${parsed.path})` : ''}`;
      }
    } catch {
      // plain string message
    }
    return { hasError: true, message: sanitizeErrorMessage(displayMsg) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const scope = this.props.label || 'NOVBIE Shell';
    console.error(`[NOVBIE ErrorBoundary] Component="${scope}"`, {
      name: error?.name || 'Error',
      message: sanitizeErrorMessage(error?.message || ''),
      componentStack: (info?.componentStack || '').split('\n').slice(0, 5).join('\n'),
    });
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  private handleClearCacheAndReload = () => {
    void clearAppCachesOnly().finally(() => {
      window.location.reload();
    });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.compact) {
        return (
          <div className="h-full w-full flex items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl novbie-glass p-6 text-center space-y-3 shadow-lg">
              <div className="mx-auto w-11 h-11 rounded-xl bg-[#E83F59]/15 border border-[#E83F59]/30 flex items-center justify-center text-[#E83F59]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F5F6FC]">
                {this.props.label ? `Unable to load ${this.props.label}` : 'Section interrupted'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#929BAE] break-words leading-relaxed">
                {this.state.message}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[40px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Try again</span>
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-[100dvh] novbie-surface-backdrop flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl novbie-glass p-7 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#E83F59]/15 border border-[#E83F59]/30 flex items-center justify-center text-[#E83F59]">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-[#F5F6FC]">
                Something interrupted NOVBIE
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE] break-words leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-5 py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Recover view</span>
              </button>
              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101A2D] px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-[#F5F6FC] hover:border-[#3478FF]/40 min-h-[44px]"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#3478FF]" />
                <span>Refresh app cache</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#929BAE]">
              Refreshing cache keeps your login session and Firestore data intact.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
