import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches render crashes anywhere below it and shows an integrated
 * recovery screen instead of a white screen (DESIGN.md: no browser dialogs).
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="flex flex-col h-screen w-screen bg-void-black text-slate-100 items-center justify-center gap-4 font-sans select-none">
          <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Client Fault Detected
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="text-sm text-slate-400 max-w-md text-center font-mono tabular-nums">
            {this.state.error?.message ?? 'Unknown render error'}
          </p>
          <button
            onClick={this.handleReload}
            className="mt-2 px-4 py-2 rounded-md bg-primary-accent text-black text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary-accent/80"
          >
            Reload Client
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
