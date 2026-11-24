import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, errorInfo, {
      userAgent: navigator.userAgent,
      path: window.location.href,
    });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <p style={{ marginBottom: '16px', fontSize: '16px' }}>
            Something went wrong. Please refresh the page.
          </p>
          {process.env.NODE_ENV !== 'production' && this.state.error && (
            <p
              style={{
                marginBottom: '16px',
                fontSize: '13px',
                color: '#b00',
                maxWidth: '480px',
                wordBreak: 'break-word',
              }}
            >
              {String(this.state.error.message || this.state.error)}
            </p>
          )}
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={this.handleReload}
              style={{
                padding: '10px 24px',
                borderRadius: '8px',
                border: 'none',
                background: '#111',
                color: '#fff',
                fontSize: '15px',
                cursor: 'pointer',
              }}
            >
              Refresh
            </button>
            <button
              onClick={this.handleGoHome}
              style={{
                padding: '10px 24px',
                borderRadius: '8px',
                border: '1px solid #111',
                background: '#fff',
                color: '#111',
                fontSize: '15px',
                cursor: 'pointer',
              }}
            >
              Go to Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
