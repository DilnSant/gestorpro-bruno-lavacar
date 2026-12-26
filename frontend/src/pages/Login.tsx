import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useCompany } from '../context/CompanyContext';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';

const Login = () => {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [processando, setProcessando] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const { login, authError } = useCompany();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { passwordReset?: boolean; inviteEmail?: string; email?: string } | null;
  const inviteEmail = locationState?.inviteEmail;
  const [email, setEmail] = useState(inviteEmail ?? locationState?.email ?? '');
  const passwordReset = locationState?.passwordReset;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setProcessando(true);
    try {
      await login(email, senha);
      navigate('/dashboard');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Não foi possível continuar.';
      setErro(
        message === 'Failed to fetch'
          ? 'Não foi possível conectar ao serviço de autenticação. Verifique a conexão e a configuração do projeto Supabase.'
          : message,
      );
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="platform-brand-icon mb-3" aria-hidden="true"><ShieldCheck size={34} /></div>
          <h1 className="text-2xl font-extrabold text-white tracking-[0.08em] m-0">
            GESTOR<span className="text-emerald-400">PRO</span>
          </h1>
          <p className="text-xs text-emerald-400 font-semibold uppercase tracking-widest mt-1 m-0">
            Gestão inteligente para sua empresa
          </p>
        </div>

        {(erro || authError) && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-sm">
            {erro || authError}
          </div>
        )}
        {passwordReset && (
          <div role="status" className="mb-4 rounded-lg border border-emerald-800 bg-emerald-950/60 p-3 text-sm text-emerald-200">
            Senha atualizada. Entre com sua nova senha.
          </div>
        )}

        <form onSubmit={enviar} autoComplete={inviteEmail ? 'off' : 'on'} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-slate-300 uppercase mb-1.5">
              E-mail
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="email"
                name={inviteEmail ? 'invited-email' : 'email'}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seuemail@empresa.com.br"
                autoComplete={inviteEmail ? 'off' : 'email'}
                required
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-neutral-950 border border-neutral-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold text-slate-300 uppercase mb-1.5">
              Senha
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                type={mostrarSenha ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full pl-9 pr-11 py-2.5 rounded-lg bg-neutral-950 border border-neutral-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
              <button type="button" aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setMostrarSenha((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                {mostrarSenha ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={processando}
            className="login-submit w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {processando ? 'Entrando…' : 'Entrar no Sistema'}
          </button>
        </form>

        <p className="mt-4 mb-0 text-center text-sm">
          <Link to="/recuperar-senha" className="font-semibold text-white underline decoration-emerald-400 underline-offset-4 hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400">
            Esqueci minha senha
          </Link>
        </p>

        <p className="text-center text-xs text-slate-500 mt-6 mb-0">
          Acesso seguro ao GestorPro
        </p>
      </div>
    </div>
  );
};

export default Login;
