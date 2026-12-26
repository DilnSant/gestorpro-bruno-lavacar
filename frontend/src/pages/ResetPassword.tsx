import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const clearCallbackTokens = () => {
      window.history.replaceState({}, document.title, window.location.pathname);
    };

    const checkSession = async () => {
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const callbackError = query.get('error') ?? hash.get('error');
      const hasRecoveryCallback = Boolean(
        query.get('code') || query.get('token_hash') || hash.get('access_token') || hash.get('token_hash'),
      );

      if (callbackError || !hasRecoveryCallback) {
        if (active) {
          setHasSession(false);
          setError('Este link é inválido ou expirado. Solicite uma nova recuperação de senha.');
          setCheckingSession(false);
        }
        clearCallbackTokens();
        return;
      }

      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (active) {
          setHasSession(Boolean(data.session));
          setRecoveryEmail(data.session?.user.email ?? null);
        }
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
      navigate('/login', { replace: true, state: { passwordReset: true, email: recoveryEmail ?? undefined } });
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
          <div className="platform-brand-icon mx-auto mb-3" aria-hidden="true"><ShieldCheck size={34} /></div>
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
                <input id="new-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required className="w-full rounded-lg border border-neutral-700 bg-neutral-950 py-2.5 pl-9 pr-11 text-sm text-white focus:border-emerald-500 focus:outline-none" />
                <button type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="mb-1.5 block text-xs font-semibold uppercase text-slate-300">Confirmar nova senha</label>
              <div className="relative"><input id="confirm-new-password" type={showConfirmation ? 'text' : 'password'} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" required className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 pr-11 text-sm text-white focus:border-emerald-500 focus:outline-none" /><button type="button" aria-label={showConfirmation ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowConfirmation((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">{showConfirmation ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
            </div>
            <button type="submit" disabled={processing} className="login-submit">
              {processing ? 'Salvando…' : 'Salvar nova senha'}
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
