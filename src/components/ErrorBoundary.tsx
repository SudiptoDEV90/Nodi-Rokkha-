import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f7f5f0] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-xl p-8">
            <h2 className="font-display text-2xl font-semibold text-stone-900 mb-3">
              Application Recovery
            </h2>
            <p className="text-sm text-stone-600 mb-4 leading-relaxed">
              Something interrupted the workspace view. You can reload to restore the session.
            </p>
            <pre className="text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg p-3 overflow-auto max-h-40 text-stone-700 mb-6">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors"
            >
              Reload Nodi Rokkha
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
