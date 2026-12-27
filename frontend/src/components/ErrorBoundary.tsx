import { Component, type ErrorInfo, type ReactNode } from 'react'
import { createShortErrorId, reportClientError } from '../utils/clientErrorReporter'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorId: string | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorId: null,
  }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorId: createShortErrorId(),
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const errorId = this.state.errorId ?? createShortErrorId()
    const traceback = [error.stack, info.componentStack].filter(Boolean).join('\n') || undefined

    reportClientError({
      error_id: errorId,
      message: error.message || 'Unhandled React rendering error',
      error_type: error.name || 'Error',
      traceback,
    })
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--ft-bg-canvas)] px-4 text-[var(--ft-text-primary)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ft-text-primary)]">
            문제가 발생했습니다
          </h1>
          <p className="mt-2 text-sm text-[var(--ft-text-secondary)]">
            화면을 표시하는 중 예기치 않은 오류가 발생했습니다. 새로고침하여 다시 시도해 주세요.
          </p>
          {this.state.errorId && (
            <p className="mt-4 rounded-lg bg-[var(--ft-bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--ft-text-muted)]">
              오류 ID: {this.state.errorId}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-[var(--ft-accent)] px-4 py-2.5 text-sm font-medium text-[var(--ft-accent-fg)] transition hover:opacity-90"
          >
            새로고침
          </button>
        </div>
      </main>
    )
  }
}
