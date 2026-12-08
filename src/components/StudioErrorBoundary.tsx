// SPDX-License-Identifier: Apache-2.0
import React from 'react';
import { RotateCcw } from 'lucide-react';

interface StudioErrorBoundaryProps {
  boundaryTitle?: string;
  compact?: boolean;
  onReset?: () => void;
  children: React.ReactNode;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class StudioErrorBoundary extends React.Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  constructor(props: StudioErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): StudioErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unexpected component error.',
    };
  }

  private handleRecover = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.boundaryTitle ?? 'Studio Panel';
    return (
      <div
        role="alert"
        className={`bg-[#0f1624] border border-amber-500/40 rounded-xl ${
          this.props.compact ? 'p-4' : 'p-6'
        } space-y-3 text-slate-200`}
      >
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-amber-300">
            {title} recovered from a file or render error
          </h3>
          <p className="text-xs text-slate-300">
            Your screenplay scenes, Flow prompts, and saved slots remain safe.{' '}
            {this.state.errorMessage}
          </p>
        </div>
        <button
          type="button"
          onClick={this.handleRecover}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
        >
          <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Reset {title}</span>
        </button>
      </div>
    );
  }
}
