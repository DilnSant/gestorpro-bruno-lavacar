import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCompany } from '../context/CompanyContext';
import {
  LayoutDashboard,
  Users,
  FileText,
  FileSignature,
  Sparkles,
  UserCheck,
  Percent,
  CalendarCheck,
  DollarSign,
  LogOut,
  Settings,
  Building2,
  Menu,
  X,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getCompany } from '../lib/services/company';

const MENU = [
  { path: '/dashboard', label: 'Painel', icon: LayoutDashboard },
  { path: '/ordens-servico', aliases: ['/service-orders'], label: 'Ordens de Serviço', icon: FileText },
  { path: '/servicos-estoque', label: 'Serviços & Estoque', icon: Sparkles },
  { path: '/clientes', aliases: ['/clients', '/vehicles'], label: 'Clientes & Veículos', icon: Users },
];

const MENU_ADMIN = [
  { path: '/orcamentos', aliases: ['/quotes'], label: 'Orçamentos', icon: FileSignature },
  { path: '/responsaveis', label: 'Equipe / Lavadores', icon: UserCheck },
  { path: '/comissoes', label: 'Comissões', icon: Percent },
  { path: '/fechamento-mensal', label: 'Fechamento Mensal', icon: CalendarCheck },
  { path: '/financeiro', label: 'Financeiro', icon: DollarSign },
];

const Layout = () => {
  const {
    user,
    logout,
    selectedCompanyId,
    selectCompanyForPlatformAdmin,
  } = useCompany();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuAberto, setMenuAberto] = useState(false);
  const [colapsado, setColapsado] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [erroLogout, setErroLogout] = useState('');

  const companyId = user?.role === 'platform_admin' ? selectedCompanyId : user?.company_id;
  const needsCompanyFetch = Boolean(companyId);
  const { data: activeCompany } = useQuery({
    queryKey: ['company', companyId],
    queryFn: () => getCompany({ targetCompanyId: companyId }),
    enabled: needsCompanyFetch,
  });
  const companyName = activeCompany?.name ?? user?.company?.name ?? 'Empresa';
  const companyLogo = activeCompany?.logo_view_url ?? activeCompany?.logo_url ?? user?.company?.logo_url;

  useEffect(() => setMenuAberto(false), [location.pathname]);

  const voltarAoAdmin = async () => {
    setSaindo(true);
    try {
      selectCompanyForPlatformAdmin(null);
      navigate('/admin');
    } finally {
      setSaindo(false);
    }
  };

  const sair = async () => {
    setErroLogout('');
    try {
      await logout();
    } catch (error) {
      setErroLogout(error instanceof Error ? error.message : 'Não foi possível encerrar a sessão.');
    }
  };

  const estaAtivo = (path: string, aliases?: string[]) => {
    if (location.pathname.startsWith(path)) return true;
    return aliases?.some((a) => location.pathname.startsWith(a)) ?? false;
  };
  const menu = user?.role === 'staff' ? MENU : [...MENU, ...MENU_ADMIN];

  return (
    <div className="layout-container">
      {menuAberto && (
        <div className="sidebar-backdrop" onClick={() => setMenuAberto(false)} aria-hidden="true" />
      )}

      <aside className={`sidebar ${menuAberto ? 'open' : ''} ${colapsado ? 'collapsed' : ''}`}>
        <div className="sidebar-header">
          <div className="flex items-center gap-2 min-w-0">
            {companyLogo ? <img src={companyLogo} alt={`Logo de ${companyName}`} className="w-[72px] h-[72px] object-contain shrink-0" /> : <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-xl bg-emerald-900 text-emerald-300"><Building2 size={25} /></span>}
            {!colapsado && (
              <div className="min-w-0">
                <h2 className="truncate font-extrabold text-sm tracking-tight text-white">{companyName}</h2>
                <p className="company-badge truncate">{activeCompany?.slogan ?? user?.company?.slogan ?? 'Ambiente da empresa'}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setColapsado((c) => !c)}
            className="hidden md:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-white hover:bg-neutral-800 transition-colors shrink-0"
            title={colapsado ? 'Expandir menu' : 'Recolher menu'}
          >
            {colapsado ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {menu.map(({ path, aliases, label, icon: Icone }) => {
            const ativo = estaAtivo(path, aliases);
            return (
              <Link
                key={path}
                to={path}
                title={colapsado ? label : undefined}
                className={`nav-item ${ativo ? 'active' : ''}`}
              >
                <Icone size={20} className="shrink-0" />
                {!colapsado && <span className="truncate">{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <Link
            to="/configuracoes"
            title={colapsado ? 'Configurações' : undefined}
            className={`nav-item ${estaAtivo('/configuracoes', ['/settings']) ? 'active' : ''}`}
          >
            <Settings size={20} className="shrink-0" />
            {!colapsado && <span>Configurações</span>}
          </Link>

          {user?.role === 'platform_admin' && (
            <Link
              to="/admin"
              onClick={() => selectCompanyForPlatformAdmin(null)}
              title={colapsado ? 'Painel Admin' : undefined}
              className={`nav-item ${location.pathname === '/admin' ? 'active' : ''}`}
            >
              <Building2 size={20} className="shrink-0" />
              {!colapsado && <span>Painel Admin</span>}
            </Link>
          )}

          {selectedCompanyId && user?.role === 'platform_admin' && (
            <button onClick={voltarAoAdmin} className="nav-item btn-logout" disabled={saindo}>
              <ArrowLeft size={20} className="shrink-0" />
              {!colapsado && <span>{saindo ? 'Voltando…' : 'Voltar ao admin'}</span>}
            </button>
          )}

          <button onClick={() => void sair()} className="nav-item btn-logout text-red-400 hover:text-red-300">
            <LogOut size={20} className="shrink-0" />
            {!colapsado && <span>Sair</span>}
          </button>
        </div>
      </aside>

      <main className="main-content bg-slate-50">
        <header className="topbar bg-neutral-950 md:bg-white border-b border-neutral-800 md:border-slate-200 text-white md:text-slate-900">
          <div className="flex items-center gap-3 md:hidden">
            <button
              className="menu-toggle text-white"
              onClick={() => setMenuAberto((aberto) => !aberto)}
              aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={menuAberto}
            >
              {menuAberto ? <X size={22} /> : <Menu size={22} />}
            </button>
            {companyLogo ? <img src={companyLogo} alt={`Logo de ${companyName}`} className="w-8 h-8 object-contain rounded" /> : <Building2 size={23} className="text-emerald-400" />}
            <span className="font-bold text-sm">{companyName}</span>
          </div>
          <div className="user-info text-sm font-medium flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
            <span>Olá, {user?.name}</span>
          </div>
        </header>

        <div className="page-content bg-slate-50">
          {erroLogout && <div className="alert-error">{erroLogout}</div>}
          {selectedCompanyId && user?.role === 'platform_admin' && (
            <div className="impersonation-banner">
              <span>
                Você está acompanhando <strong>{companyName}</strong> como Administrador Principal.
                As permissões do desenvolvedor e as regras do Supabase continuam ativas.
              </span>
              <button className="btn-secondary" onClick={voltarAoAdmin} disabled={saindo}>
                {saindo ? 'Voltando…' : 'Voltar ao Painel da Plataforma'}
              </button>
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default Layout;
