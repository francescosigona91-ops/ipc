import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('Errore rendering Ordini IPC:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      const currentHref = typeof window !== 'undefined' ? window.location.href : '/';
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4 text-center">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Impossibile caricare Ordini IPC
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Si è verificato un problema nel browser durante l’avvio dell’app. Ricarica la pagina oppure aprila direttamente in Safari o Chrome.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 px-4 text-sm font-semibold text-white transition-colors"
              >
                Ricarica pagina
              </button>
              <a
                href={currentHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center justify-center"
              >
                Apri in nuova scheda
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
