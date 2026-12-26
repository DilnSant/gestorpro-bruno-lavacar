import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function RequestPasswordReset() {
  const [email, setEmail] = useState('');
  const [processing, setProcessing] = useState(false);
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestReset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProcessing(true);
    setError(null);
    try {
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/redefinir-senha`,
      });
      if (requestError) throw requestError;
      setRequested(true);
    } catch {
      setError('Não foi possível enviar o link. Verifique sua conexão e tente novamente.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <main className="min-h-screen bg-neutral-950 flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900 p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="platform-brand-icon mx-auto mb-3" aria-hidden="true"><ShieldCheck size={34} /></div>
          <h1 className="m-0 text-xl font-extrabold text-white">Recuperar senha</h1>
          <p className="mt-2 mb-0 text-sm text-slate-400">Informe o e-mail da sua conta para receber as instruções.</p>
        </div>

        {requested ? (
          <div role="status" className="rounded-lg border border-emerald-800 bg-emerald-950/60 p-4 text-sm text-emerald-200">
            Se o e-mail estiver cadastrado, enviaremos um link para redefinir sua senha. Confira também a pasta de spam.
          </div>
        ) : (
          <form onSubmit={requestReset} className="space-y-4">
            {error && <div role="alert" className="rounded-lg border border-red-800 bg-red-950/60 p-3 text-sm text-red-200">{error}</div>}
            <div>
              <label htmlFor="recovery-email" className="mb-1.5 block text-xs font-semibold uppercase text-slate-300">E-mail</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="recovery-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-950 py-2.5 pl-9 pr-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <button type="submit" disabled={processing} className="login-submit">
              {processing ? 'Enviando…' : 'Enviar link de recuperação'}
            </button>
          </form>
        )}

        <p className="mt-5 mb-0 text-center text-sm">
          <Link to="/login" className="font-semibold text-white underline decoration-emerald-400 underline-offset-4 hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400">Voltar para entrar</Link>
        </p>
      </section>
    </main>
  );
}
