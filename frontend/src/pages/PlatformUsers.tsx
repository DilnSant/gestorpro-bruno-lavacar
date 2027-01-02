import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, ShieldCheck, UserRoundCog, UserPlus, Pencil, Power } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { inviteCompanyAdmin, listPlatformCompanyChoices, listPlatformUsers, updatePlatformUser, type PlatformUser } from '../lib/services/admin';

type Draft = { name: string; email: string; companyId: string };
const EMPTY_DRAFT: Draft = { name: '', email: '', companyId: '' };

export default function PlatformUsers({ invitationsOnly = false }: { invitationsOnly?: boolean }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<PlatformUser | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [errorText, setErrorText] = useState('');
  const [successText, setSuccessText] = useState('');
  const { data: users = [], isLoading, error } = useQuery({ queryKey: ['platform-users'], queryFn: listPlatformUsers });
  const { data: companies = [] } = useQuery({ queryKey: ['platform-company-choices'], queryFn: listPlatformCompanyChoices, enabled: !invitationsOnly });
  const shown = invitationsOnly ? users.filter((user) => user.invitationPending) : users;
  const title = invitationsOnly ? 'Convites enviados' : 'Administradores';
  const EmptyIcon = invitationsOnly ? Mail : UserRoundCog;

  const save = useMutation({
    mutationFn: async () => {
      if (editing) return updatePlatformUser({ id: editing.id, name: draft.name, companyId: draft.companyId, isActive: editing.isActive });
      return inviteCompanyAdmin(draft.companyId, draft.email, draft.name);
    },
    onSuccess: async () => {
      setErrorText('');
      setSuccessText(editing ? 'Administrador atualizado.' : 'Convite de administrador enviado.');
      setEditing(null);
      setFormOpen(false);
      setDraft(EMPTY_DRAFT);
      await queryClient.invalidateQueries({ queryKey: ['platform-users'] });
    },
    onError: (error) => setErrorText(error instanceof Error ? error.message : 'Não foi possível salvar o administrador.'),
  });
  const toggleActive = useMutation({
    mutationFn: (user: PlatformUser) => updatePlatformUser({ id: user.id, name: user.name, companyId: user.companyId ?? '', isActive: !user.isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['platform-users'] }),
    onError: (error) => setErrorText(error instanceof Error ? error.message : 'Não foi possível alterar a situação do administrador.'),
  });

  const openNew = () => {
    setEditing(null);
    setDraft({ ...EMPTY_DRAFT, companyId: companies[0]?.id ?? '' });
    setErrorText('');
    setSuccessText('');
    setFormOpen(true);
  };
  const openEdit = (user: PlatformUser) => {
    setEditing(user);
    setDraft({ name: user.name, email: user.email, companyId: user.companyId ?? '' });
    setErrorText('');
    setSuccessText('');
    setFormOpen(true);
  };

  return <>
    <PageHeader title={title} subtitle={invitationsOnly ? 'Convites pendentes e seu estado de confirmação.' : 'Administradores vinculados às empresas da plataforma.'} />
    {!invitationsOnly && <div className="mb-4 flex justify-end"><button type="button" onClick={openNew} className="btn-primary inline-flex items-center gap-2"><UserPlus size={16} /> Novo administrador</button></div>}
    {error && <div role="alert" className="alert-error">{error instanceof Error ? error.message : 'Não foi possível carregar esta lista.'}</div>}
    {errorText && <div role="alert" className="alert-error">{errorText}</div>}
    {successText && <div role="status" className="alert-success">{successText}</div>}
    {isLoading ? <p>Carregando…</p> : shown.length === 0 ? <div className="platform-empty"><span><EmptyIcon size={22} /></span><strong>{invitationsOnly ? 'Nenhum convite pendente' : 'Nenhum administrador cadastrado'}</strong><p>{invitationsOnly ? 'Os convites aceitos deixam de aparecer nesta lista.' : 'Crie um administrador e envie um convite individual para uma empresa.'}</p></div> : <div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>Administrador</th><th>Empresa</th><th>Conta</th><th>Convidado em</th>{!invitationsOnly && <th>Ações</th>}</tr></thead><tbody>{shown.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><span>{user.email}</span></td><td>{user.companyName}</td><td><span className={`platform-status ${!user.isActive ? '' : user.invitationPending ? 'status-pending' : 'status-active'}`}><ShieldCheck size={13} />{!user.isActive ? 'Inativa' : user.invitationPending ? 'Convite pendente' : 'Ativa'}</span></td><td>{user.invitedAt ? new Date(user.invitedAt).toLocaleDateString('pt-BR') : '—'}</td>{!invitationsOnly && <td><div className="flex items-center gap-2"><button type="button" onClick={() => openEdit(user)} aria-label={`Editar ${user.name}`} className="text-slate-600 hover:text-emerald-700"><Pencil size={16} /></button><button type="button" onClick={() => toggleActive.mutate(user)} aria-label={`${user.isActive ? 'Desativar' : 'Reativar'} ${user.name}`} className="text-slate-600 hover:text-emerald-700"><Power size={16} /></button></div></td>}</tr>)}</tbody></table></div>}

    {formOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><form onSubmit={(event) => { event.preventDefault(); setErrorText(''); save.mutate(); }} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 shadow-2xl"><div><h2 className="m-0 text-lg font-bold text-slate-900">{editing ? 'Editar administrador' : 'Convidar administrador'}</h2><p className="mb-0 mt-1 text-sm text-slate-500">O convite concede apenas o perfil de administrador da empresa selecionada.</p></div><label className="block text-sm font-semibold text-slate-700">Nome completo<input required maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>{!editing && <label className="block text-sm font-semibold text-slate-700">E-mail<input type="email" required value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>}<label className="block text-sm font-semibold text-slate-700">Empresa<select required value={draft.companyId} onChange={(event) => setDraft({ ...draft, companyId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"><option value="">Selecione uma empresa</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => { setEditing(null); setDraft(EMPTY_DRAFT); setFormOpen(false); }}>Cancelar</button><button type="submit" className="btn-primary" disabled={save.isPending || !draft.companyId}>{save.isPending ? 'Salvando…' : editing ? 'Salvar alterações' : 'Enviar convite'}</button></div></form></div>}
  </>;
}
