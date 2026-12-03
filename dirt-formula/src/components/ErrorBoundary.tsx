import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0B0F14] text-slate-100">
          <div className="max-w-md w-full rounded-lg bg-[#111720] border border-slate-700 p-6 space-y-4">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
              F1 Dirt Drift · Recovery
            </div>
            <h1 className="font-display text-2xl font-bold uppercase text-white">
              Display Layer Interrupted
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {this.state.message} Your saved progress, garage, and settings are intact.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-sm cursor-pointer"
            >
              Retry View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
