import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Edit3, LogIn, MailPlus, Power, Trash2 } from 'lucide-react';
import { inviteCompanyAdmin, listAdminCompanies, setAdminCompanyStatus, softDeleteAdminCompany, type AdminCompany } from '../lib/services/admin';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { SkeletonCards } from '../components/Skeleton';

const AdminPanel = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { selectCompanyForPlatformAdmin } = useCompany();
  const [busca, setBusca] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCompanyId, setInviteCompanyId] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');

  const { data: empresas = [], isLoading } = useQuery({
    queryKey: ['admin-companies'],
    queryFn: listAdminCompanies,
  });

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return empresas;
    return empresas.filter((e) => e.name.toLowerCase().includes(termo));
  }, [empresas, busca]);

  const acessarComo = (empresa: AdminCompany) => {
    selectCompanyForPlatformAdmin(empresa.id);
    navigate('/dashboard');
  };

  const convite = useMutation({
    mutationFn: () => inviteCompanyAdmin(inviteCompanyId, inviteEmail, inviteName),
    onSuccess: () => {
      setInviteName('');
      setInviteEmail('');
      setInviteError('');
      setInviteSuccess('Convite enviado. O administrador convidado receberá um link para criar a própria senha.');
    },
    onError: (error) => {
      setInviteError(error instanceof Error ? error.message : 'Não foi possível enviar o convite.');
      setInviteSuccess('');
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
  const toggleStatus = useMutation({ mutationFn: ({ id, status }: { id: string; status: 'active' | 'inactive' }) => setAdminCompanyStatus(id, status), onSuccess: refresh });
  const removeCompany = useMutation({ mutationFn: softDeleteAdminCompany, onSuccess: refresh });
  const routeNotice = (location.state as { notice?: string } | null)?.notice;

  return (
    <>
      <PageHeader
        title="Empresas cadastradas"
        subtitle={`${empresas.length} ${empresas.length === 1 ? 'empresa cadastrada' : 'empresas cadastradas'} na plataforma`}
        actions={(
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setInviteOpen((open) => !open)}><MailPlus size={17} /> Convidar administrador</button>
            <Link to="/admin/empresas/nova" className="btn-primary inline-flex items-center gap-2"><Building2 size={17} /> Nova empresa</Link>
          </div>
        )}
      />

      {routeNotice && <div role="status" className="alert-success mb-4">{routeNotice}</div>}
      {(toggleStatus.error || removeCompany.error) && <div role="alert" className="alert-error mb-4">{(toggleStatus.error || removeCompany.error)?.message || 'Não foi possível alterar a empresa.'}</div>}
      {inviteSuccess && <div role="status" className="alert-success mb-4">{inviteSuccess}</div>}
      {inviteOpen && (
        <form
          onSubmit={(event) => { event.preventDefault(); setInviteError(''); setInviteSuccess(''); convite.mutate(); }}
          className="mb-5 space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-lg"
        >
          <div>
            <h2 className="m-0 text-base font-bold text-slate-900">Convidar administrador de empresa</h2>
            <p className="mb-0 mt-1 text-sm text-slate-500">A pessoa receberá acesso administrativo somente à empresa selecionada.</p>
          </div>
          {inviteError && <div role="alert" className="alert-error">{inviteError}</div>}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">
              Empresa
              <select aria-label="Empresa do administrador" required value={inviteCompanyId} onChange={(event) => setInviteCompanyId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                <option value="">Selecione uma empresa</option>
                {empresas.map((empresa) => <option key={empresa.id} value={empresa.id}>{empresa.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Nome
              <input aria-label="Nome do administrador" required maxLength={120} value={inviteName} onChange={(event) => setInviteName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              E-mail
              <input aria-label="E-mail do administrador" type="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setInviteOpen(false)}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={convite.isPending || isLoading || empresas.length === 0}>
              {convite.isPending ? 'Enviando…' : 'Enviar convite'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <input
          className="search-input"
          type="search"
          placeholder="Buscar empresa pelo nome"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar empresa"
        />
      </div>

      {isLoading ? (
        <SkeletonCards />
      ) : filtradas.length === 0 ? (
        <EmptyState
          icon={<Building2 size={28} />}
          title={empresas.length === 0 ? 'Nenhuma empresa cadastrada' : 'Nada encontrado'}
          description={
            empresas.length === 0
              ? 'As oficinas aparecem aqui assim que concluírem o cadastro inicial.'
              : 'Nenhuma empresa corresponde à busca.'
          }
        />
      ) : (
        <div className="grid-cards">
          {filtradas.map((empresa) => (
            <article key={empresa.id} className="card platform-company-admin-card">
              <div className="platform-company-card-head">
                {empresa.logoViewUrl ? <img src={empresa.logoViewUrl} alt={`Logo de ${empresa.name}`} /> : <span className="platform-company-placeholder"><Building2 size={22} /></span>}
                <span className={`platform-status status-${empresa.status}`}>{empresa.status === 'active' ? 'Ativa' : empresa.status === 'inactive' ? 'Inativa' : 'Pendente'}</span>
              </div>
              <h3 style={{ margin: '0 0 .25rem', fontSize: '1.0625rem' }}>{empresa.name}</h3>
              {empresa.trade_name && <p className="platform-card-subtitle">Nome fantasia: {empresa.trade_name}</p>}
              <div className="platform-company-details">
                <span><small>CNPJ</small>{empresa.cnpj || 'Não informado'}</span>
                <span><small>E-mail</small>{empresa.email || 'Não informado'}</span>
                <span><small>Administrador</small>{empresa.adminName || 'Convite ainda não enviado'}{empresa.adminEmail && <small>{empresa.adminEmail}</small>}</span>
                <span><small>Cadastrada em</small>{new Date(empresa.createdAt).toLocaleDateString('pt-BR')}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                {[
                  ['Clientes', empresa.stats.clients],
                  ['Veículos', empresa.stats.vehicles],
                  ['Ordens', empresa.stats.serviceOrders],
                  ['Orçamentos', empresa.stats.quotes],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo as string} style={{ padding: '0.5rem 0.75rem', backgroundColor: 'var(--bg-color)', borderRadius: 'var(--radius-md)' }}>
                    <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{rotulo}</p>
                    <strong>{valor}</strong>
                  </div>
                ))}
              </div>

              <div className="platform-card-actions">
                <button className="btn-primary" onClick={() => acessarComo(empresa)}><LogIn size={16} /> Acessar empresa</button>
                <Link className="btn-secondary" to={`/admin/empresas/${empresa.id}/editar`} aria-label={`Editar ${empresa.name}`}><Edit3 size={16} /> Editar</Link>
                <button className="btn-secondary" disabled={toggleStatus.isPending} onClick={() => toggleStatus.mutate({ id: empresa.id, status: empresa.status === 'active' ? 'inactive' : 'active' })}><Power size={16} /> {empresa.status === 'active' ? 'Desativar' : 'Ativar'}</button>
                <button className="btn-danger" onClick={() => { if (window.confirm(`Excluir ${empresa.name}? Os dados operacionais serão preservados e o acesso será bloqueado.`)) removeCompany.mutate(empresa.id); }}><Trash2 size={16} /> Excluir</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
};

export default AdminPanel;
