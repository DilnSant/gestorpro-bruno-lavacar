import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, CarFront, ClipboardList, UsersRound } from 'lucide-react';
import { listAdminCompanies, type AdminCompany } from '../lib/services/admin';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';

function accessCompany(company: AdminCompany, select: (id: string | null) => void, navigate: ReturnType<typeof useNavigate>) {
  select(company.id);
  navigate('/dashboard');
}

export default function PlatformOverview() {
  const navigate = useNavigate();
  const { selectCompanyForPlatformAdmin } = useCompany();
  const { data: companies = [], isLoading, error } = useQuery({ queryKey: ['admin-companies'], queryFn: listAdminCompanies });
  const totals = useMemo(() => companies.reduce((summary, company) => ({
    clients: summary.clients + company.stats.clients,
    vehicles: summary.vehicles + company.stats.vehicles,
    orders: summary.orders + company.stats.serviceOrders,
  }), { clients: 0, vehicles: 0, orders: 0 }), [companies]);

  return <div className="space-y-6">
    <PageHeader title="Visão Geral" subtitle="Acompanhe as empresas e a utilização da plataforma." actions={<Link className="btn-primary inline-flex items-center gap-2" to="/admin/empresas/nova"><Building2 size={17} /> Nova empresa</Link>} />
    {error && <div role="alert" className="alert-error">{error instanceof Error ? error.message : 'Não foi possível carregar o painel.'}</div>}
    <div className="platform-metric-grid">
      {[
        { label: 'Empresas cadastradas', value: companies.length, icon: Building2 },
        { label: 'Clientes', value: totals.clients, icon: UsersRound },
        { label: 'Veículos', value: totals.vehicles, icon: CarFront },
        { label: 'Ordens de serviço', value: totals.orders, icon: ClipboardList },
      ].map(({ label, value, icon: Icon }) => <article key={label} className="platform-metric"><span className="platform-metric-icon"><Icon size={19} /></span><div><p>{label}</p><strong>{isLoading ? '…' : value.toLocaleString('pt-BR')}</strong></div></article>)}
    </div>
    <section className="platform-section-card">
      <div className="platform-section-heading"><div><h2>Empresas da plataforma</h2><p>Selecione uma empresa para acompanhar sua operação.</p></div><Link to="/admin/empresas" className="platform-text-link">Ver todas <ArrowRight size={16} /></Link></div>
      {isLoading ? <p>Carregando empresas…</p> : companies.length === 0 ? <p>Nenhuma empresa cadastrada.</p> : <div className="platform-company-grid">
        {companies.slice(0, 4).map((company) => <article key={company.id} className="platform-company-card">
          <div className="platform-company-card-head">{company.logoViewUrl ? <img src={company.logoViewUrl} alt={`Logo de ${company.name}`} /> : <span className="platform-company-placeholder"><Building2 size={22} /></span>}<span className={`platform-status status-${company.status}`}>{company.status === 'active' ? 'Ativa' : company.status === 'inactive' ? 'Inativa' : 'Pendente'}</span></div>
          <h3>{company.name}</h3><p>{company.adminName ?? 'Administrador não convidado'}</p>
          <button className="platform-access-button" onClick={() => accessCompany(company, selectCompanyForPlatformAdmin, navigate)}>Acessar empresa <ArrowRight size={16} /></button>
        </article>)}
      </div>}
    </section>
  </div>;
}
