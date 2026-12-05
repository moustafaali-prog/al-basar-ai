import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
  area?: string;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

/**
 * A failed lazy chunk should not leave a blank screen or an apparently frozen
 * workflow. The reload action is especially useful after a deployment while
 * an older service-worker cache is being replaced.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`Al-Basar ${this.props.area ?? 'app'} error`, error, errorInfo);
  }

  private retry = () => {
    this.setState({ error: null });
  };

  private reload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <section className="app-error-card" role="alert" aria-live="assertive">
        <strong>تعذر فتح {this.props.area ?? 'هذا الجزء'}.</strong>
        <span>بيانات الفحص المحلية محفوظة. أعد المحاولة أو حدّث التطبيق ثم تابع.</span>
        <div className="app-error-card__actions">
          <button type="button" className="m3-btn m3-btn--primary" onClick={this.retry}>
            إعادة المحاولة
          </button>
          <button type="button" className="m3-btn m3-btn--outline" onClick={this.reload}>
            تحديث التطبيق
          </button>
        </div>
      </section>
    );
  }
}
