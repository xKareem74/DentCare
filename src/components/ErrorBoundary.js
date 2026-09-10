import React from 'react';
import { handleComponentError } from '../services/errorService';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    handleComponentError(error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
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
            padding: 40,
            fontFamily: 'sans-serif',
            background: '#f5f5f5',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 40,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 4px 24px rgba(0,0,0,0.10)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
            <h2 style={{ color: '#d32f2f', margin: '0 0 8px' }}>Something went wrong</h2>
            <p style={{ color: '#666', margin: '0 0 24px', fontSize: 14 }}>
              An unexpected error occurred. The error has been logged. Please try reloading the
              page, or contact support if the problem persists.
            </p>
            {this.state.error && (
              <details style={{ textAlign: 'left', marginBottom: 24 }}>
                <summary
                  style={{ cursor: 'pointer', color: '#999', fontSize: 12, marginBottom: 8 }}
                >
                  Error details
                </summary>
                <pre
                  style={{
                    background: '#f5f5f5',
                    padding: 12,
                    borderRadius: 6,
                    fontSize: 11,
                    overflow: 'auto',
                    whiteSpace: 'pre-wrap',
                    color: '#333',
                    maxHeight: 200,
                  }}
                >
                  {this.state.error.toString()}
                </pre>
              </details>
            )}
            <button
              onClick={this.handleReload}
              style={{
                background: '#4F46E5',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '10px 24px',
                fontSize: 14,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Try Again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
