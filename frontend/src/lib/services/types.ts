import { supabase } from '../supabase';
import type { Database } from '../database.types';

export type QueryScope = {
  targetCompanyId?: string | null;
};

export type AppProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'role' | 'company_id'
>;

export async function getCurrentProfile(): Promise<AppProfile> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throwServiceError(authError, 'Não foi possível validar a sessão.');
  if (!authData.user) throw new Error('É necessário entrar novamente.');

  const { data, error } = await supabase
    .from('profiles')
    .select('id,role,company_id')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível carregar o perfil autenticado.');
  if (!data) throw new Error('O perfil autenticado não está provisionado.');
  return data;
}

export function requireRoles(
  profile: AppProfile,
  roles: AppProfile['role'][],
  message: string,
) {
  if (!roles.includes(profile.role)) throw new Error(message);
}

export function companyIdForScope(profile: AppProfile, scope?: QueryScope) {
  if (profile.role === 'platform_admin') {
    if (!scope?.targetCompanyId) {
      throw new Error('Selecione uma empresa para continuar.');
    }
    return scope.targetCompanyId;
  }
  if (!profile.company_id) throw new Error('O perfil autenticado não possui uma empresa.');
  if (scope?.targetCompanyId && scope.targetCompanyId !== profile.company_id) {
    throw new Error('Você não tem permissão para acessar esta empresa.');
  }
  return profile.company_id;
}

export function throwServiceError(
  error: { code?: string; message: string },
  fallback: string,
  duplicateMessage?: string,
): never {
  if (error.code === '23505' && duplicateMessage) {
    throw new Error(duplicateMessage);
  }
  if (error.code === '42501' || error.message.toLowerCase().includes('row-level security')) {
    throw new Error('Você não tem permissão para realizar esta operação.');
  }
  if (error.code === '23503') {
    throw new Error('O registro relacionado não foi encontrado nesta empresa.');
  }
  throw new Error(error.message || fallback);
}

export function ensureNonEmpty(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${field} é obrigatório.`);
  return normalized;
}

export function applyCompanyFilter<T extends { eq: (column: string, value: string) => T }>(
  query: T,
  targetCompanyId?: string | null,
) {
  return targetCompanyId ? query.eq('company_id', targetCompanyId) : query;
}
