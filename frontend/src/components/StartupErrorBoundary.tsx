import { Component, type ErrorInfo, type ReactNode } from 'react';

type StartupErrorBoundaryProps = {
  children: ReactNode;
};

type StartupErrorBoundaryState = {
  error: Error | null;
};

export class StartupErrorBoundary extends Component<StartupErrorBoundaryProps, StartupErrorBoundaryState> {
  state: StartupErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): StartupErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error('Falha desconhecida ao iniciar o aplicativo.') };
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo) {
    // A mensagem visível no fallback é mais útil do que uma tela vazia quando
    // a configuração pública do cliente não foi injetada no build.
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main
        role="alert"
        className="min-h-screen bg-neutral-950 flex items-center justify-center p-6 text-slate-100"
      >
        <section className="w-full max-w-lg rounded-2xl border border-red-900 bg-neutral-900 p-8 shadow-2xl">
          <h1 className="m-0 text-xl font-bold text-white">Não foi possível iniciar o Gestor Pro</h1>
          <p className="mt-3 text-sm text-slate-300">
            A configuração pública do aplicativo não foi carregada. Confira as variáveis
            <code className="mx-1 text-emerald-300">VITE_SUPABASE_URL</code> e
            <code className="mx-1 text-emerald-300">VITE_SUPABASE_ANON_KEY</code> no ambiente de publicação.
          </p>
          <p className="mt-4 break-words text-xs text-red-300">{this.state.error.message}</p>
        </section>
      </main>
    );
  }
}
