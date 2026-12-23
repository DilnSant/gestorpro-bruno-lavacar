import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { createAdminCompany, inviteCompanyAdmin, listAdminCompanies, updateAdminCompany, type AdminCompanyDraft } from '../lib/services/admin';

const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

export default function AdminCompanyForm() {
  const { companyId } = useParams();
  const editing = Boolean(companyId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: companies } = useQuery({ queryKey: ['admin-companies'], queryFn: listAdminCompanies, enabled: editing });
  const company = companies?.find((item) => item.id === companyId);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    const data = new FormData(event.currentTarget);
    const draft: AdminCompanyDraft = {
      name: text(data, 'name'),
      trade_name: text(data, 'trade_name') || null,
      legal_name: text(data, 'legal_name') || null,
      cnpj: text(data, 'cnpj'),
      phone: text(data, 'phone') || null,
      email: text(data, 'email') || null,
      address: text(data, 'address') || null,
      status: text(data, 'status') as AdminCompanyDraft['status'],
    };
    try {
      if (editing && companyId) {
        await updateAdminCompany(companyId, draft);
      } else {
        const created = await createAdminCompany(draft);
        const adminName = text(data, 'admin_name');
        const adminEmail = text(data, 'admin_email');
        try {
          await inviteCompanyAdmin(created.id, adminEmail, adminName);
        } catch (inviteError) {
          await queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
          navigate('/admin/empresas', { replace: true, state: { notice: `Empresa cadastrada. O convite não foi enviado: ${inviteError instanceof Error ? inviteError.message : 'erro de envio'}. Você pode tentar novamente pela lista de empresas.` } });
          return;
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
      navigate('/admin/empresas', { replace: true, state: { notice: editing ? 'Cadastro da empresa atualizado.' : 'Empresa cadastrada e convite enviado ao administrador.' } });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar a empresa.');
    } finally {
      setSaving(false);
    }
  };

  if (editing && companies === undefined) return <p>Carregando empresa…</p>;
  if (editing && !company) return <div role="alert" className="alert-error">Empresa não encontrada.</div>;

  return <>
    <PageHeader title={editing ? 'Editar empresa' : 'Cadastrar nova empresa'} subtitle={editing ? 'Atualize os dados cadastrais da empresa.' : 'Cadastre a empresa e envie o convite ao administrador responsável.'} />
    <form className="platform-form-card" onSubmit={(event) => void save(event)}>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <h2>Dados da empresa</h2>
      <div className="platform-form-grid">
        <label>Nome da empresa *<input name="name" required defaultValue={company?.name ?? ''} /></label>
        <label>Nome fantasia<input name="trade_name" defaultValue={company?.trade_name ?? ''} /></label>
        <label>Razão social<input name="legal_name" defaultValue={company?.legal_name ?? ''} /></label>
        <label>CNPJ *<input name="cnpj" required inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" defaultValue={company?.cnpj ?? ''} /></label>
        <label>Telefone<input name="phone" defaultValue={company?.phone ?? ''} /></label>
        <label>E-mail da empresa<input name="email" type="email" defaultValue={company?.email ?? ''} /></label>
        <label className="platform-form-wide">Endereço<input name="address" defaultValue={company?.address ?? ''} /></label>
        <label>Situação inicial
          <select name="status" defaultValue={company?.status ?? 'active'}>
            <option value="active">Ativa</option><option value="pending">Pendente</option><option value="inactive">Inativa</option>
          </select>
        </label>
      </div>
      {!editing && <>
        <h2 className="platform-form-subheading">Administrador responsável</h2>
        <div className="platform-form-grid">
          <label>Nome do administrador *<input name="admin_name" required maxLength={120} /></label>
          <label>E-mail do administrador *<input name="admin_email" type="email" required /></label>
        </div>
        <p className="platform-form-help">O sistema enviará um convite individual. O administrador criará a senha no link recebido. Uma empresa pendente ou inativa só poderá ser acessada depois de ativada.</p>
      </>}
      <div className="platform-form-actions"><button type="button" className="btn-secondary" onClick={() => navigate('/admin/empresas')}>Cancelar</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Cadastrar e convidar'}</button></div>
    </form>
  </>;
}
