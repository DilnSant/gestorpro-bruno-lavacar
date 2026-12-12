import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type InviteStep = 'ready' | 'password' | 'done';

function inviteErrorMessage(code: string | null) {
  if (code === 'otp_expired' || code === 'access_denied') {
    return 'Este convite expirou ou já foi utilizado. Peça ao administrador da empresa para enviar um novo convite.';
  }
  if (code) return 'Não foi possível validar este convite. Peça ao administrador da empresa para enviar um novo.';
  return null;
}

export default function AcceptInvite() {
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState<InviteStep>('ready');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [verificationAttempted, setVerificationAttempted] = useState(false);
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  const hashParams = useMemo(() => new URLSearchParams(location.hash.slice(1)), [location.hash]);
  const sessionCallbackInvite = hashParams.get('type') === 'invite' && hashParams.has('access_token');
  const linkError = inviteErrorMessage(hashParams.get('error_code'));
  const canVerify = Boolean(tokenHash && type === 'invite' && !linkError && !verificationAttempted);

  const clearInviteUrl = useCallback(() => {
    window.history.replaceState({}, '', location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    if (!sessionCallbackInvite) return;
    let active = true;
    const restoreInviteSession = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!active) return;
        clearInviteUrl();
        if (sessionError || !data.session) {
          setError('Não foi possível confirmar a sessão deste convite. Peça ao administrador para enviar um novo convite.');
          return;
        }
        setStep('password');
      } catch {
        if (!active) return;
        clearInviteUrl();
        setError('Não foi possível confirmar a sessão do convite por causa de uma falha de conexão.');
      }
    };
    void restoreInviteSession();
    return () => { active = false; };
  }, [sessionCallbackInvite, clearInviteUrl]);

  const acceptInvite = async () => {
    if (!tokenHash || type !== 'invite') {
      setError('Este link de convite está incompleto. Peça ao administrador para enviar um novo convite.');
      return;
    }
    setVerificationAttempted(true);
    setProcessing(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'invite',
      });
      clearInviteUrl();
      if (verifyError) {
        setError(inviteErrorMessage(verifyError.code ?? null) ?? 'Não foi possível validar o convite. Verifique sua conexão ou peça um novo convite ao administrador.');
        return;
      }
      setStep('password');
    } catch {
      clearInviteUrl();
      setError('Não foi possível validar o convite por causa de uma falha de conexão. Tente novamente ou peça um novo convite ao administrador.');
    } finally {
      setProcessing(false);
    }
  };

  const savePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('A senha deve ter pelo menos 8 caracteres.');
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
      setStep('done');
      clearInviteUrl();
    } catch {
      setError('Não foi possível salvar a senha. Confira sua conexão e tente novamente.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-xl">
        <img src="/images/logo-menor.png" alt="Bruno Lava Car" className="mx-auto mb-5 h-20 w-20 object-contain" />
        <h1 className="text-center text-2xl font-bold text-slate-900">Acesso à equipe</h1>

        {(error || linkError) && (
          <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error || linkError}
          </p>
        )}

        {step === 'ready' && (
          <div className="mt-6 text-center">
            {!linkError && <p className="mb-5 text-slate-600">{sessionCallbackInvite ? 'Confirmando seu convite…' : 'Aceite o convite para criar seu acesso ao sistema.'}</p>}
            {canVerify ? (
              <button type="button" onClick={acceptInvite} disabled={processing} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
                {processing ? 'Validando convite…' : 'Aceitar convite'}
              </button>
            ) : !linkError && !sessionCallbackInvite && (
              <p role="alert" className="text-sm text-red-700">Este link está incompleto ou inválido. Peça ao administrador para enviar um novo convite.</p>
            )}
          </div>
        )}

        {step === 'password' && (
          <form onSubmit={savePassword} className="mt-6 space-y-4">
            <p className="text-center text-slate-600">Convite validado. Crie uma senha para acessar o sistema.</p>
            <label className="block text-sm font-medium text-slate-700" htmlFor="invite-password">Nova senha
              <input id="invite-password" aria-label="Nova senha" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium text-slate-700" htmlFor="invite-password-confirm">Confirme a senha
              <input id="invite-password-confirm" aria-label="Confirme a senha" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <button type="submit" disabled={processing} className="w-full rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
              {processing ? 'Salvando…' : 'Salvar senha e entrar'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="mt-6 text-center">
            <p className="mb-5 text-emerald-700">Convite aceito e senha cadastrada.</p>
            <button type="button" onClick={() => navigate('/dashboard', { replace: true })} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white">Acessar o sistema</button>
            <p className="mt-3 text-sm"><Link to="/login" className="text-emerald-700 underline">Ir para o login</Link></p>
          </div>
        )}
      </section>
    </main>
  );
}
