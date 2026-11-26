import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    background:
      'radial-gradient(circle at 50% 18%, rgba(255, 196, 92, 0.12), transparent 55%), #17120d',
  },
  card: {
    width: '100%',
    maxWidth: 540,
    padding: '26px 26px 22px',
    borderRadius: 18,
    border: '2px solid #4a2f1b',
    background:
      'radial-gradient(circle at 18% 8%, rgba(255, 255, 255, 0.75), transparent 34%), #f7e6b5',
    color: '#2b2118',
    boxShadow:
      '0 0 0 1px rgba(255, 230, 180, 0.18), 0 28px 80px rgba(0, 0, 0, 0.62)',
  },
  title: {
    margin: 0,
    fontSize: 24,
    fontWeight: 900,
    letterSpacing: 1,
    lineHeight: 1.35,
  },
  rule: {
    height: 3,
    margin: '12px 0 14px',
    borderRadius: 999,
    background: 'linear-gradient(90deg, #f5a623, rgba(245, 166, 35, 0.08))',
  },
  subtitle: {
    margin: '0 0 14px',
    fontSize: 14,
    fontWeight: 700,
    lineHeight: 1.6,
    color: '#5a3b22',
  },
  message: {
    margin: 0,
    padding: '12px 14px',
    maxHeight: 190,
    overflow: 'auto',
    borderRadius: 10,
    border: '1px solid rgba(74, 47, 27, 0.28)',
    background: 'rgba(74, 47, 27, 0.08)',
    color: '#3a2514',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 13,
    lineHeight: 1.55,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 20,
  },
  primaryButton: {
    padding: '12px 20px',
    borderRadius: 12,
    border: '2px solid #3a2514',
    background: '#f5a623',
    color: '#2b2118',
    fontSize: 15,
    fontWeight: 900,
    cursor: 'pointer',
    boxShadow: '0 4px 0 rgba(58, 37, 20, 0.35)',
  },
  secondaryButton: {
    padding: '12px 20px',
    borderRadius: 12,
    border: '2px solid #3a2514',
    background: '#fff8e6',
    color: '#2b2118',
    fontSize: 15,
    fontWeight: 900,
    cursor: 'pointer',
    boxShadow: '0 4px 0 rgba(58, 37, 20, 0.22)',
  },
};

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught a render error:', error, info.componentStack);
  }

  private handleGoBase = (): void => {
    window.location.hash = 'base';
    this.setState({ hasError: false, message: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div style={styles.backdrop} role="alert">
        <div style={styles.card}>
          <h1 style={styles.title}>畫面發生預期外錯誤</h1>
          <div style={styles.rule} />
          <p style={styles.subtitle}>貓咪們遇到了突發狀況，請嘗試返回基地或重新載入頁面。</p>
          <pre style={styles.message}>{this.state.message || '未知錯誤'}</pre>
          <div style={styles.actions}>
            <button type="button" style={styles.primaryButton} onClick={this.handleGoBase}>
              返回貓咪基地
            </button>
            <button type="button" style={styles.secondaryButton} onClick={this.handleReload}>
              重新載入頁面
            </button>
          </div>
        </div>
      </div>
    );
  }
}
