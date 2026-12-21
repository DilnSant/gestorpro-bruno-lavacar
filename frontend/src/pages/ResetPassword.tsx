import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const clearCallbackTokens = () => {
      window.history.replaceState({}, document.title, window.location.pathname);
    };

    const checkSession = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (active) setHasSession(Boolean(data.session));
      } catch {
        if (active) setError('Não foi possível validar o link. Solicite uma nova recuperação de senha.');
      } finally {
        clearCallbackTokens();
        if (active) setCheckingSession(false);
      }
    };

    void checkSession();
    return () => { active = false; };
  }, []);

  const savePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmation) {
      setError('As senhas não são iguais.');
      return;
    }

    setProcessing(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      await supabase.auth.signOut({ scope: 'local' });
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch {
      setError('Não foi possível atualizar a senha. Solicite um novo link e tente novamente.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <main className="min-h-screen bg-neutral-950 flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900 p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <img src="/images/logo-menor.png" alt="Bruno Lava Car" className="mx-auto mb-3 h-24 w-24 object-contain" />
          <h1 className="m-0 text-xl font-extrabold text-white">Definir nova senha</h1>
          <p className="mt-2 mb-0 text-sm text-slate-400">Crie uma senha com pelo menos 8 caracteres.</p>
        </div>

        {checkingSession ? (
          <p role="status" className="text-center text-sm text-slate-300">Validando link…</p>
        ) : !hasSession ? (
          <div role="alert" className="rounded-lg border border-red-800 bg-red-950/60 p-4 text-sm text-red-200">
            {error ?? 'Este link é inválido ou expirado. Solicite uma nova recuperação de senha.'}
          </div>
        ) : (
          <form onSubmit={savePassword} className="space-y-4">
            {error && <div role="alert" className="rounded-lg border border-red-800 bg-red-950/60 p-3 text-sm text-red-200">{error}</div>}
            <div>
              <label htmlFor="new-password" className="mb-1.5 block text-xs font-semibold uppercase text-slate-300">Nova senha</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required className="w-full rounded-lg border border-neutral-700 bg-neutral-950 py-2.5 pl-9 pr-3 text-sm text-white focus:border-emerald-500 focus:outline-none" />
              </div>
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="mb-1.5 block text-xs font-semibold uppercase text-slate-300">Confirmar nova senha</label>
              <input id="confirm-new-password" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" required className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none" />
            </div>
            <button type="submit" disabled={processing} className="login-submit">
              {processing ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </form>
        )}

        <p className="mt-5 mb-0 text-center text-sm">
          <Link to="/login" className="font-semibold text-emerald-400 hover:text-emerald-300">Voltar para entrar</Link>
        </p>
      </section>
    </main>
  );
}
