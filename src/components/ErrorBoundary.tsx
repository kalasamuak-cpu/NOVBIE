import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
  label?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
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
        displayMsg = `${parsed.error}${parsed.path ? ` (${parsed.operationType} ${parsed.path})` : ''}`;
      }
    } catch {
      // plain string message
    }
    return { hasError: true, message: displayMsg };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('NOVBIE ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.compact) {
        return (
          <div className="h-full w-full flex items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl novbie-glass p-6 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-xl bg-[#E83F59]/15 border border-[#E83F59]/30 flex items-center justify-center text-[#E83F59]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F5F6FC]">
                {this.props.label ? `Unable to load ${this.props.label}` : 'Section interrupted'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#929BAE] break-words">
                {this.state.message}
              </p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-4 py-2 text-xs font-semibold text-[#F5F6FC] min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try again</span>
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-[100dvh] novbie-surface-backdrop flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl novbie-glass p-7 text-center shadow-2xl">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#E83F59]/15 border border-[#E83F59]/30 flex items-center justify-center text-[#E83F59]">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-[#F5F6FC]">
              Something interrupted NOVBIE
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl novbie-gradient-bg px-5 py-2.5 text-sm font-semibold text-[#F5F6FC] min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload NOVBIE</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
