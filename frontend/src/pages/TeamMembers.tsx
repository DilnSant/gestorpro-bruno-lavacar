import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, MailPlus, Plus, Trash2, UserCheck, X } from 'lucide-react';
import { deleteTeamMember, inviteStaff, listTeamMembers, saveTeamMember, type TeamMemberDraft, type TeamMemberRow } from '../lib/services/team';
import { getCompany } from '../lib/services/company';
import { useCompany } from '../context/CompanyContext';
import { companyIdentityName } from '../lib/companyIdentity';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';

const FUNCOES = ['Lavador', 'Polidor', 'Detalhador', 'Higienizador', 'Gerente'];

const TeamMembers = () => {
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const identityCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const { data: selectedCompany } = useQuery({
    queryKey: ['company', identityCompanyId],
    queryFn: () => getCompany({ targetCompanyId: identityCompanyId }),
    enabled: Boolean(identityCompanyId),
  });
  const identityName = companyIdentityName(user, selectedCompany?.name);
  const scope = selectedCompanyId ? { targetCompanyId: selectedCompanyId } : undefined;
  const [modalAberto, setModalAberto] = useState(false);
  const [conviteAberto, setConviteAberto] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('Lavador');
  const [phone, setPhone] = useState('');
  const [commission, setCommission] = useState('0');
  const [active, setActive] = useState(true);
  const [erro, setErro] = useState('');
  const [erroConvite, setErroConvite] = useState('');
  const [sucessoConvite, setSucessoConvite] = useState('');

  const { data: membros = [], isLoading } = useQuery({
    queryKey: ['team', selectedCompanyId],
    queryFn: () => listTeamMembers(scope),
  });

  const salvar = useMutation({
    mutationFn: (payload: TeamMemberDraft) => saveTeamMember(editandoId, payload, scope),
    onSuccess: () => {
      setErro('');
      setModalAberto(false);
      queryClient.invalidateQueries({ queryKey: ['team', selectedCompanyId] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível salvar.'),
  });

  const alternarAtivo = useMutation({
    mutationFn: (m: TeamMemberRow) => saveTeamMember(m.id, {
      name: m.name,
      role: m.role,
      phone: m.phone,
      commission_percent: m.commission_percent,
      active: !m.active,
    }, scope),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team', selectedCompanyId] }),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => deleteTeamMember(id, scope),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team', selectedCompanyId] }),
  });

  const convidar = useMutation({
    mutationFn: () => inviteStaff(inviteEmail, inviteName),
    onSuccess: () => {
      setInviteName('');
      setInviteEmail('');
      setErroConvite('');
      setSucessoConvite('Convite enviado por e-mail. O acesso é separado do cadastro de responsável.');
    },
    onError: (e) => {
      setErroConvite(e instanceof Error ? e.message : 'Não foi possível enviar o convite.');
      setSucessoConvite('');
    },
  });

  const abrirNovo = () => {
    setEditandoId(null);
    setName('');
    setRole('Lavador');
    setPhone('');
    setCommission('0');
    setActive(true);
    setErro('');
    setModalAberto(true);
  };

  const abrirEditar = (m: TeamMemberRow) => {
    setEditandoId(m.id);
    setName(m.name);
    setRole(m.role);
    setPhone(m.phone ?? '');
    setCommission(String(m.commission_percent));
    setActive(m.active);
    setErro('');
    setModalAberto(true);
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    salvar.mutate({
      name,
      role,
      phone: phone || null,
      commission_percent: Number(commission) || 0,
      active,
    });
  };

  const enviarConvite = (e: React.FormEvent) => {
    e.preventDefault();
    setErroConvite('');
    setSucessoConvite('');
    convidar.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 m-0">
            Equipe / Responsáveis
          </h1>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Lavadores, polidores, detalhadores e higienizadores de {identityName}.
          </p>
        </div>
        <button
          type="button"
          onClick={abrirNovo}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm"
        >
          <Plus size={18} /> Novo Responsável
        </button>
        {user?.role === 'company_admin' && (
          <button
            type="button"
            onClick={() => setConviteAberto((open) => !open)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-500 text-emerald-800 font-bold text-sm"
          >
            <MailPlus size={18} /> Convidar acesso
          </button>
        )}
      </div>

      {erro && <div className="alert-error">{erro}</div>}
      {sucessoConvite && <div className="alert-success">{sucessoConvite}</div>}
      {conviteAberto && user?.role === 'company_admin' && (
        <form onSubmit={enviarConvite} className="bg-white shadow-lg rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 m-0">Convidar para acessar o sistema</h2>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              O convite cria um acesso de equipe; o cadastro como responsável por OS continua separado.
            </p>
          </div>
          {erroConvite && <div className="alert-error">{erroConvite}</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600">
              Nome
              <input
                value={inviteName}
                onChange={(event) => setInviteName(event.target.value)}
                required
                maxLength={120}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              E-mail
              <input
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                required
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setConviteAberto(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={convidar.isPending}>
              {convidar.isPending ? 'Enviando…' : 'Enviar convite'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border-0 shadow-lg rounded-lg p-5">
        {isLoading ? (
          <SkeletonRows count={4} />
        ) : membros.length === 0 ? (
          <EmptyState
            icon={<UserCheck size={28} />}
            title="Nenhum responsável cadastrado"
            description="Cadastre sua equipe de lavadores e detalhadores para atribuir às OS e calcular comissões."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Nome</th>
                  <th className="py-2.5 px-3">Função</th>
                  <th className="py-2.5 px-3">Telefone</th>
                  <th className="py-2.5 px-3">Comissão (%)</th>
                  <th className="py-2.5 px-3">Ativo</th>
                  <th className="py-2.5 px-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {membros.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-3 px-3 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-3 px-3 text-slate-600">{m.role}</td>
                    <td className="py-3 px-3 text-slate-600">{m.phone || '—'}</td>
                    <td className="py-3 px-3 font-bold text-amber-600">{m.commission_percent}%</td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => alternarAtivo.mutate(m)}
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          m.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.active ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => abrirEditar(m)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                        >
                          <Edit size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Remover ${m.name}?`)) excluir.mutate(m.id);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 m-0">
                {editandoId ? 'Editar Responsável' : 'Novo Responsável'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={enviar} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nome *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Função *</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                >
                  {FUNCOES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Telefone
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(48) 99999-9999"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Comissão (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={commission}
                    onChange={(e) => setCommission(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Responsável ativo
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvar.isPending}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm"
                >
                  {salvar.isPending ? 'Salvando…' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamMembers;
