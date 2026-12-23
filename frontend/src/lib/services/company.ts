import { supabase } from '../supabase';
import type { Database } from '../database.types';
import { createSignedFileUrl } from './storage';
import {
  companyIdForScope,
  getCurrentProfile,
  requireRoles,
  throwServiceError,
  type QueryScope,
} from './types';

type CompanyRow = Database['public']['Tables']['Company']['Row'];

export type CompanySettingsDraft = Partial<
  Pick<
    CompanyRow,
    | 'name'
    | 'trade_name'
    | 'legal_name'
    | 'logo_storage_key'
    | 'logo_url'
    | 'primary_color'
    | 'slogan'
    | 'phone'
    | 'email'
    | 'address'
    | 'city_state'
    | 'website'
    | 'instagram'
    | 'facebook'
    | 'cnpj'
  >
>;

export type CompanySettings = CompanyRow & { logo_view_url: string | null };

const COMPANY_COLUMNS =
  'id,name,trade_name,legal_name,status,deleted_at,logo_storage_key,logo_url,primary_color,slogan,phone,email,address,city_state,website,instagram,facebook,cnpj,domain,createdAt,updatedAt';

async function mapCompany(row: CompanyRow): Promise<CompanySettings> {
  const logoViewUrl = row.logo_storage_key
    ? await createSignedFileUrl(row.logo_storage_key)
    : null;
  return { ...row, logo_view_url: logoViewUrl };
}

function normalizeDraft(input: CompanySettingsDraft) {
  const normalized: CompanySettingsDraft = {};
  if (input.name !== undefined) normalized.name = input.name;
  if (input.trade_name !== undefined) normalized.trade_name = input.trade_name;
  if (input.legal_name !== undefined) normalized.legal_name = input.legal_name;
  if (input.logo_storage_key !== undefined) normalized.logo_storage_key = input.logo_storage_key;
  if (input.logo_storage_key !== undefined) normalized.logo_url = null;
  if (input.primary_color !== undefined) normalized.primary_color = input.primary_color;
  if (input.slogan !== undefined) normalized.slogan = input.slogan;
  if (input.phone !== undefined) normalized.phone = input.phone;
  if (input.email !== undefined) normalized.email = input.email;
  if (input.address !== undefined) normalized.address = input.address;
  if (input.city_state !== undefined) normalized.city_state = input.city_state;
  if (input.website !== undefined) normalized.website = input.website;
  if (input.instagram !== undefined) normalized.instagram = input.instagram;
  if (input.facebook !== undefined) normalized.facebook = input.facebook;
  if (input.cnpj !== undefined) normalized.cnpj = input.cnpj;

  if (normalized.name !== undefined) {
    const name = normalized.name.trim();
    if (!name) throw new Error('O nome da empresa não pode ficar em branco.');
    normalized.name = name;
  }
  if (
    normalized.primary_color !== undefined
    && !/^#[0-9a-f]{6}$/i.test(normalized.primary_color)
  ) {
    throw new Error('A cor principal deve usar o formato hexadecimal #RRGGBB.');
  }
  return normalized;
}

export async function getCompany(scope?: QueryScope): Promise<CompanySettings> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin', 'company_admin', 'staff'], 'Acesso restrito à administração da empresa.');
  const companyId = companyIdForScope(profile, scope);
  const { data, error } = await supabase
    .from('Company')
    .select(COMPANY_COLUMNS)
    .eq('id', companyId)
    .maybeSingle();

  if (error) throwServiceError(error, 'Não foi possível carregar os dados da empresa.');
  if (!data) throw new Error('Empresa não encontrada ou sem permissão para acessá-la.');
  return mapCompany(data);
}

export async function saveCompany(
  input: CompanySettingsDraft,
  scope?: QueryScope,
): Promise<CompanySettings> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin', 'company_admin'], 'Acesso restrito à administração da empresa.');
  const companyId = companyIdForScope(profile, scope);
  const draft = normalizeDraft(input);
  if (Object.keys(draft).length === 0) throw new Error('Informe ao menos um campo para atualizar.');

  const { data, error } = await supabase
    .from('Company')
    .update(draft)
    .eq('id', companyId)
    .select(COMPANY_COLUMNS)
    .maybeSingle();

  if (error) throwServiceError(error, 'Não foi possível salvar os dados da empresa.');
  if (!data) throw new Error('Empresa não encontrada ou sem permissão para atualizá-la.');
  return mapCompany(data);
}
