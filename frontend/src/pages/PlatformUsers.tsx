import { useQuery } from '@tanstack/react-query';
import { Mail, ShieldCheck, UserRoundCog } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { listPlatformUsers } from '../lib/services/admin';

export default function PlatformUsers({ invitationsOnly = false }: { invitationsOnly?: boolean }) {
  const { data: users = [], isLoading, error } = useQuery({ queryKey: ['platform-users'], queryFn: listPlatformUsers });
  const shown = invitationsOnly ? users.filter((user) => user.invitationPending) : users;
  const title = invitationsOnly ? 'Convites enviados' : 'Administradores';
  const EmptyIcon = invitationsOnly ? Mail : UserRoundCog;
  return <>
    <PageHeader title={title} subtitle={invitationsOnly ? 'Convites pendentes e seu estado de confirmação.' : 'Administradores vinculados às empresas da plataforma.'} />
    {error && <div role="alert" className="alert-error">{error instanceof Error ? error.message : 'Não foi possível carregar esta lista.'}</div>}
    {isLoading ? <p>Carregando…</p> : shown.length === 0 ? <div className="platform-empty"><span><EmptyIcon size={22} /></span><strong>{invitationsOnly ? 'Nenhum convite pendente' : 'Nenhum administrador cadastrado'}</strong><p>{invitationsOnly ? 'Os convites aceitos deixam de aparecer nesta lista.' : 'Convide um administrador ao cadastrar uma empresa ou pela lista de empresas.'}</p></div> : <div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>Administrador</th><th>Empresa</th><th>Conta</th><th>Convidado em</th></tr></thead><tbody>{shown.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><span>{user.email}</span></td><td>{user.companyName}</td><td><span className={`platform-status ${user.invitationPending ? 'status-pending' : 'status-active'}`}><ShieldCheck size={13} />{user.invitationPending ? 'Convite pendente' : 'Ativa'}</span></td><td>{user.invitedAt ? new Date(user.invitedAt).toLocaleDateString('pt-BR') : '—'}</td></tr>)}</tbody></table></div>}
  </>;
}
