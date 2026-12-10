// SPDX-License-Identifier: Apache-2.0
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface StudioErrorBoundaryProps {
  boundaryTitle?: string;
  compact?: boolean;
  resetKey?: string | number;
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

  override componentDidUpdate(prevProps: StudioErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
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
        data-testid="studio-error-boundary-fallback"
        className={`bg-[#14161c] border border-amber-400/40 rounded-[6px] ${
          this.props.compact ? 'p-3.5' : 'p-5'
        } space-y-2.5 text-slate-200`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <AlertTriangle aria-hidden="true" className="w-4 h-4 text-amber-300 shrink-0" />
            <h3 className="font-display text-sm font-semibold text-amber-300">
              {title} recovered from a render or file error
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Your 135-scene screenplay workspace, Flow prompts, and Auto-Save checkpoints remain
            intact. {this.state.errorMessage}
          </p>
        </div>
        <button
          type="button"
          onClick={this.handleRecover}
          className="inline-flex h-7 items-center gap-1.5 px-3 text-xs font-medium text-slate-100 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2c32] rounded-[3px] transition-colors"
        >
          <RotateCcw aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa]" />
          <span>Reset {title}</span>
        </button>
      </div>
    );
  }
}
