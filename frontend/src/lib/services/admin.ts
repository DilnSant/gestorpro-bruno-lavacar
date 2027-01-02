import { supabase } from '../supabase';
import type { Database } from '../database.types';
import { getCurrentProfile, requireRoles, throwServiceError } from './types';
import { createSignedFileUrl } from './storage';

type CompanyRow = Database['public']['Tables']['Company']['Row'];

export type AdminCompany = Pick<
  CompanyRow,
  'id' | 'name' | 'trade_name' | 'legal_name' | 'logo_url' | 'primary_color' | 'phone' | 'email' | 'address' | 'cnpj' | 'status' | 'createdAt'
> & {
  logo_storage_key: string | null;
  logoViewUrl: string | null;
  adminName: string | null;
  adminEmail: string | null;
  stats: { clients: number; vehicles: number; serviceOrders: number; quotes: number };
};

const COMPANY_COLUMNS = 'id,name,trade_name,legal_name,logo_storage_key,logo_url,primary_color,phone,email,address,cnpj,status,createdAt';

export type AdminCompanyDraft = Pick<CompanyRow, 'name' | 'trade_name' | 'legal_name' | 'cnpj' | 'phone' | 'email' | 'address' | 'status'> & {
  logo_storage_key?: CompanyRow['logo_storage_key'];
};
export type PlatformUser = {
  id: string;
  email: string;
  name: string;
  companyId: string | null;
  companyName: string;
  createdAt: string;
  invitedAt: string | null;
  confirmedAt: string | null;
  invitationPending: boolean;
  isActive: boolean;
};

export type PlatformCompanyChoice = Pick<CompanyRow, 'id' | 'name'>;

function validateCompanyDraft(input: AdminCompanyDraft): AdminCompanyDraft {
  const normalized = {
    ...input,
    name: input.name.trim(),
    trade_name: input.trade_name?.trim() || null,
    legal_name: input.legal_name?.trim() || null,
    cnpj: input.cnpj?.replace(/\D/g, '') ?? '',
    phone: input.phone?.trim() || null,
    email: input.email?.trim().toLowerCase() || null,
    address: input.address?.trim() || null,
  };
  if (!normalized.name) throw new Error('Informe o nome da empresa.');
  if (normalized.cnpj.length !== 14) throw new Error('Informe um CNPJ com 14 dígitos.');
  if (normalized.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) throw new Error('Informe um e-mail válido para a empresa.');
  return normalized;
}

async function countForCompany(
  table: 'Client' | 'Vehicle' | 'ServiceOrder' | 'Quote',
  companyId: string,
) {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId);
  if (error) throwServiceError(error, 'Não foi possível calcular os indicadores da empresa.');
  return count ?? 0;
}

export async function listAdminCompanies(): Promise<AdminCompany[]> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');

  const { data, error } = await supabase
    .from('Company')
    .select(COMPANY_COLUMNS)
    .is('deleted_at', null)
    .order('name');
  if (error) throwServiceError(error, 'Não foi possível carregar as empresas da plataforma.');

  const directory = await listPlatformUsers();
  const adminByCompany = new Map<string, PlatformUser>();
  for (const admin of directory) {
    if (admin.companyId && !adminByCompany.has(admin.companyId)) adminByCompany.set(admin.companyId, admin);
  }

  return Promise.all(
    (data ?? []).map(async (company) => {
      const [clients, vehicles, serviceOrders, quotes] = await Promise.all([
        countForCompany('Client', company.id),
        countForCompany('Vehicle', company.id),
        countForCompany('ServiceOrder', company.id),
        countForCompany('Quote', company.id),
      ]);
      return {
        ...company,
        logoViewUrl: company.logo_storage_key ? await createSignedFileUrl(company.logo_storage_key) : null,
        adminName: adminByCompany.get(company.id)?.name ?? null,
        adminEmail: adminByCompany.get(company.id)?.email ?? null,
        stats: { clients, vehicles, serviceOrders, quotes },
      };
    }),
  );
}

export async function listPlatformUsers(): Promise<PlatformUser[]> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const { data, error } = await supabase.functions.invoke('platform-directory', { body: {} });
  if (error) throwServiceError(error, 'Não foi possível carregar administradores e convites.');
  return (data?.users ?? []) as PlatformUser[];
}

export async function listPlatformCompanyChoices(): Promise<PlatformCompanyChoice[]> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const { data, error } = await supabase.from('Company').select('id,name').is('deleted_at', null).order('name');
  if (error) throwServiceError(error, 'Não foi possível carregar as empresas.');
  return data ?? [];
}

export async function updatePlatformUser(input: { id: string; name: string; companyId: string; isActive: boolean }): Promise<void> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const name = input.name.trim();
  if (!name || name.length > 120) throw new Error('O nome deve ter entre 1 e 120 caracteres.');
  if (!input.companyId) throw new Error('Selecione a empresa do administrador.');
  const { error } = await supabase.functions.invoke('platform-directory', {
    body: { action: 'update', id: input.id, name, companyId: input.companyId, isActive: input.isActive },
  });
  if (error) throwServiceError(error, 'Não foi possível atualizar o administrador.');
}

export async function createAdminCompany(input: AdminCompanyDraft): Promise<CompanyRow> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const draft = validateCompanyDraft(input);
  const { data, error } = await supabase.from('Company').insert(draft).select('*').single();
  if (error) throwServiceError(error, 'Não foi possível cadastrar a empresa.', 'Já existe uma empresa cadastrada com este CNPJ.');
  return data;
}

export async function updateAdminCompany(companyId: string, input: AdminCompanyDraft): Promise<CompanyRow> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const draft = validateCompanyDraft(input);
  const { data, error } = await supabase.from('Company').update(draft).eq('id', companyId).is('deleted_at', null).select('*').maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível atualizar a empresa.', 'Já existe uma empresa cadastrada com este CNPJ.');
  if (!data) throw new Error('Empresa não encontrada.');
  return data;
}

export async function setAdminCompanyStatus(companyId: string, status: CompanyRow['status']): Promise<void> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const { data, error } = await supabase.from('Company').update({ status }).eq('id', companyId).is('deleted_at', null).select('id').maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível alterar a situação da empresa.');
  if (!data) throw new Error('Empresa não encontrada.');
}

export async function softDeleteAdminCompany(companyId: string): Promise<void> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const { data, error } = await supabase.from('Company').update({ deleted_at: new Date().toISOString(), status: 'inactive' }).eq('id', companyId).is('deleted_at', null).select('id').maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível arquivar a empresa.');
  if (!data) throw new Error('Empresa não encontrada.');
}

export async function inviteCompanyAdmin(companyId: string, email: string, name: string): Promise<void> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();
  if (!companyId) throw new Error('Selecione uma empresa para o administrador.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Informe um e-mail válido.');
  if (!normalizedName) throw new Error('Informe o nome do administrador convidado.');

  const { error } = await supabase.functions.invoke('invite-admin', {
    body: { company_id: companyId, email: normalizedEmail, name: normalizedName },
  });
  if (error) throwServiceError(error, 'Não foi possível enviar o convite de administrador.');
}
