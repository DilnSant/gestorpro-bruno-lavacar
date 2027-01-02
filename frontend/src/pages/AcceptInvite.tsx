import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';

type InviteStep = 'ready' | 'password';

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
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyLogoUrl, setCompanyLogoUrl] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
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
        setInviteEmail(data.session.user.email ?? '');
        setInviteName(typeof data.session.user.user_metadata?.display_name === 'string' ? data.session.user.user_metadata.display_name : '');
        setCompanyName(typeof data.session.user.user_metadata?.company_name === 'string' ? data.session.user.user_metadata.company_name : '');
        setCompanyLogoUrl(typeof data.session.user.user_metadata?.company_logo_url === 'string' ? data.session.user.user_metadata.company_logo_url : '');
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
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'invite',
      });
      clearInviteUrl();
      if (verifyError) {
        setError(inviteErrorMessage(verifyError.code ?? null) ?? 'Não foi possível validar o convite. Verifique sua conexão ou peça um novo convite ao administrador.');
        return;
      }
      setInviteEmail(data.user?.email ?? '');
      setInviteName(typeof data.user?.user_metadata?.display_name === 'string' ? data.user.user_metadata.display_name : '');
      setCompanyName(typeof data.user?.user_metadata?.company_name === 'string' ? data.user.user_metadata.company_name : '');
      setCompanyLogoUrl(typeof data.user?.user_metadata?.company_logo_url === 'string' ? data.user.user_metadata.company_logo_url : '');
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
      clearInviteUrl();
    } catch {
      setError('Não foi possível salvar a senha. Confira sua conexão e tente novamente.');
      setProcessing(false);
      return;
    }

    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) {
        setError('A senha foi salva, mas não foi possível encerrar a sessão do convite. Atualize a página antes de entrar.');
        return;
      }
      navigate('/login', { replace: true, state: { inviteEmail } });
    } catch {
      setError('A senha foi salva, mas não foi possível encerrar a sessão do convite. Atualize a página antes de entrar.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <main className="min-h-screen bg-neutral-950 flex items-center justify-center p-6">
      <section className="w-full max-w-lg rounded-2xl border border-neutral-800 bg-neutral-900 p-8 shadow-2xl">
        {companyLogoUrl ? <img src={companyLogoUrl} alt={`Logo de ${companyName || 'empresa convidante'}`} className="mx-auto mb-5 h-20 w-20 object-contain" /> : <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-emerald-700 bg-neutral-950 text-emerald-400" aria-label="Identidade do Gestor Pro"><ShieldCheck size={34} /></div>}
        <h1 className="text-center text-2xl font-bold text-white">Acesso à equipe</h1>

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
            <p className="text-center text-slate-300">Convite validado. Crie uma senha para acessar o sistema.</p>
            {(inviteName || inviteEmail) && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {inviteName && <label className="block text-xs font-medium text-slate-400">Nome<input aria-label="Nome do convidado" readOnly value={inviteName} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-slate-200" /></label>}
              {inviteEmail && <label className="block text-xs font-medium text-slate-400">E-mail<input aria-label="E-mail do convidado" readOnly value={inviteEmail} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-slate-200" /></label>}
            </div>}
            <label className="block text-sm font-medium text-slate-300" htmlFor="invite-password">Nova senha
              <span className="relative mt-1 block"><input id="invite-password" aria-label="Nova senha" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 pr-11 text-white focus:border-emerald-500 focus:outline-none" /><button type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
            </label>
            <label className="block text-sm font-medium text-slate-300" htmlFor="invite-password-confirm">Confirme a senha
              <span className="relative mt-1 block"><input id="invite-password-confirm" aria-label="Confirme a senha" type={showConfirmation ? 'text' : 'password'} autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 pr-11 text-white focus:border-emerald-500 focus:outline-none" /><button type="button" aria-label={showConfirmation ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowConfirmation((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">{showConfirmation ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
            </label>
            <button type="submit" disabled={processing} className="w-full rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
              {processing ? 'Salvando…' : 'Salvar senha e ir para o login'}
            </button>
          </form>
        )}

      </section>
    </main>
  );
}
