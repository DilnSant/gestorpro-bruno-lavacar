import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Building2, ChevronLeft, ChevronRight, CircleHelp, LayoutDashboard, Plus,
  LogOut, Mail, Menu, Settings2, ShieldCheck, UserRoundCog, X,
} from 'lucide-react';
import { useCompany } from '../context/CompanyContext';

const NAV_ITEMS = [
  { to: '/admin', label: 'Visão Geral', icon: LayoutDashboard, end: true },
  { to: '/admin/empresas', label: 'Empresas cadastradas', icon: Building2 },
  { to: '/admin/empresas/nova', label: 'Cadastrar nova empresa', icon: Plus, end: true },
  { to: '/admin/administradores', label: 'Administradores', icon: UserRoundCog, end: true },
  { to: '/admin/convites', label: 'Convites enviados', icon: Mail, end: true },
  { to: '/admin/configuracoes', label: 'Configurações da plataforma', icon: Settings2, end: true },
];

export default function PlatformLayout() {
  const { user, logout } = useCompany();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const signOut = async () => {
    setLogoutError('');
    try {
      await logout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Não foi possível encerrar a sessão.');
    }
  };

  return (
    <div className="platform-shell">
      {mobileOpen && <button className="platform-backdrop" aria-label="Fechar menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`platform-sidebar ${mobileOpen ? 'platform-sidebar-open' : ''} ${collapsed ? 'platform-sidebar-collapsed' : ''}`}>
        <div className="platform-brand">
          <div className="platform-brand-icon"><ShieldCheck size={25} /></div>
          {!collapsed && <div><strong>GESTOR<span>PRO</span></strong><small>GESTÃO DA PLATAFORMA</small></div>}
          <button className="platform-collapse" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}>
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        </div>
        <div className="platform-nav-caption">{!collapsed && 'GESTÃO DA PLATAFORMA'}</div>
        <nav className="platform-nav" aria-label="Gestão da plataforma">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => {
            const active = end
              ? location.pathname === to
              : location.pathname === to || (location.pathname.startsWith(`${to}/`) && location.pathname !== '/admin/empresas/nova');
            return <Link key={to} to={to} onClick={() => setMobileOpen(false)} title={collapsed ? label : undefined} aria-current={active ? 'page' : undefined} className={`platform-nav-item ${active ? 'active' : ''}`}>
              <Icon size={19} /><span>{label}</span>
            </Link>;
          })}
        </nav>
        <div className="platform-sidebar-bottom">
          {!collapsed && <div className="platform-support"><CircleHelp size={17} /><span>Console da plataforma</span></div>}
          <button type="button" onClick={() => void signOut()} aria-label="Sair" className="platform-nav-item platform-logout">
            <LogOut size={19} /><span>Sair</span>
          </button>
        </div>
      </aside>

      <main className="platform-main">
        <header className="platform-topbar">
          <button className="platform-menu-button" onClick={() => setMobileOpen((open) => !open)} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}>
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <h1 className="platform-topbar-title">Painel do Administrador da Plataforma</h1>
          <div className="platform-identity">
            <div className="platform-avatar">{(user?.name || 'D').trim().charAt(0).toUpperCase()}</div>
            <div className="platform-identity-copy"><strong>{user?.name || 'Administrador Principal'}</strong><span>{user?.email}</span><small>Administrador Principal</small></div>
          </div>
        </header>
        <div className="platform-content">
          {logoutError && <div role="alert" className="alert-error">{logoutError}</div>}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
