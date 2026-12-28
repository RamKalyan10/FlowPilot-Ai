import React from 'react';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';
import { reportFrontendError } from '@/observability/telemetry';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error) {
    reportFrontendError('js_error', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="relative flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
          <AmbientGradientBackdrop variant="subtle" fixed />
          <div className="verity-card relative z-10 max-w-md rounded-2xl p-8 text-center">
            <div className="verity-eyebrow mb-2 text-accent">Runtime Exception</div>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Something went wrong</h2>
            <p className="mt-2 text-sm text-muted-foreground">{this.state.error?.message || 'Unexpected UI error'}</p>
            <button
              className="mt-6 inline-flex h-9 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
