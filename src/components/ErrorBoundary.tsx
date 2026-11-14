import React from 'react';

type ErrorBoundaryState = {
  hasError: boolean;
  error?: Error;
};

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Keep the console useful in development; plug Sentry here later.
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-background text-text-primary">
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-8 text-center space-y-4">
          <h1 className="text-2xl font-display font-bold">Algo correu mal</h1>
          <p className="text-sm text-text-muted">
            A aplicação encontrou um erro inesperado. Os seus dados guardados não foram alterados.
          </p>
          {this.state.error && (
            <pre className="text-left text-[11px] text-text-muted bg-surface-variant rounded-lg p-3 overflow-auto max-h-32">
              {this.state.error.message}
            </pre>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-colors"
          >
            Recarregar aplicação
          </button>
        </div>
      </div>
    );
  }
}
