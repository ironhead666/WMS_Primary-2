import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let friendly = 'Terjadi gangguan saat memuat atau menyinkronkan data aplikasi.';
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'Akses database ditolak oleh aturan keamanan. Pastikan akun Google terverifikasi dan memiliki izin workspace.'
          : parsed.error;
      }
    } catch {
      if (raw && raw.length < 240) {
        friendly = raw;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: unknown) {
    console.error('WMS ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-light-surface text-light-on-surface">
          <section
            role="alert"
            className="max-w-md w-full rounded-md bg-light-surface-container-lowest border border-light-error/30 p-6 shadow-sm flex flex-col gap-4"
          >
            <div className="flex items-center gap-2 text-light-error">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h1 className="font-headline text-headline-md text-light-on-surface">
                Sinkronisasi / Aplikasi Terganggu
              </h1>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang Aplikasi</span>
            </button>
          </section>
        </div>
      );
    }

    return this.props.children;
  }
}
