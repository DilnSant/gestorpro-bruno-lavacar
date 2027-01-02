import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  companyIdForScope,
  getCurrentProfile,
  requireRoles,
  throwServiceError,
  type QueryScope,
} from './types';

export type TeamMemberRow = Database['public']['Tables']['TeamMember']['Row'];
export type TeamMemberDraft = Pick<TeamMemberRow, 'name' | 'role'> &
  Partial<Pick<TeamMemberRow, 'email' | 'phone' | 'commission_percent' | 'active'>>;

const TEAM_COLUMNS =
  'id,company_id,name,role,email,profile_id,phone,commission_percent,active,createdAt,updatedAt';
const ADMIN_ROLES = ['platform_admin', 'company_admin'] as const;

async function getManageableCompany(scope?: QueryScope) {
  const profile = await getCurrentProfile();
  requireRoles(
    profile,
    [...ADMIN_ROLES],
    'Acesso restrito à administração da empresa.',
  );
  return { profile, companyId: companyIdForScope(profile, scope) };
}

function normalizeDraft(input: TeamMemberDraft) {
  const name = input.name.trim();
  const role = input.role.trim();
  const commission = input.commission_percent ?? 0;
  const email = input.email?.trim().toLowerCase() || null;
  if (!name) throw new Error('O nome do responsável é obrigatório.');
  if (!role) throw new Error('A função do responsável é obrigatória.');
  if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
    throw new Error('A comissão deve estar entre 0 e 100%.');
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  return {
    name,
    role,
    email,
    phone: input.phone?.trim() || null,
    commission_percent: commission,
    active: input.active ?? true,
  };
}

export async function listTeamMembers(
  scope?: QueryScope,
  activeOnly = false,
): Promise<TeamMemberRow[]> {
  const { companyId } = await getManageableCompany(scope);
  const query = supabase
    .from('TeamMember')
    .select(TEAM_COLUMNS)
    .eq('company_id', companyId)
    .order('name');
  if (activeOnly) query.eq('active', true);
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar a equipe.');
  return data ?? [];
}

export async function saveTeamMember(
  id: string | null,
  input: TeamMemberDraft,
  scope?: QueryScope,
): Promise<TeamMemberRow> {
  const { companyId } = await getManageableCompany(scope);
  const draft = normalizeDraft(input);
  const query = id
    ? supabase
        .from('TeamMember')
        .update(draft)
        .eq('id', id)
        .eq('company_id', companyId)
    : supabase.from('TeamMember').insert({ ...draft, company_id: companyId });
  const { data, error } = await query.select(TEAM_COLUMNS).maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível salvar o responsável.');
  if (!data) throw new Error('Responsável não encontrado ou sem permissão para alterá-lo.');
  return data;
}

export async function deleteTeamMember(id: string, scope?: QueryScope): Promise<void> {
  const { companyId } = await getManageableCompany(scope);
  const { data, error } = await supabase
    .from('TeamMember')
    .delete()
    .eq('id', id)
    .eq('company_id', companyId)
    .select('id')
    .maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível remover o responsável.');
  if (!data) throw new Error('Responsável não encontrado ou sem permissão para removê-lo.');
}

export async function inviteStaff(
  email: string,
  name: string,
  teamMemberId: string,
): Promise<void> {
  const profile = await getCurrentProfile();
  requireRoles(
    profile,
    ['company_admin'],
    'Somente administradores da empresa podem convidar acessos de equipe.',
  );
  if (!profile.company_id) throw new Error('O perfil autenticado não possui uma empresa.');
  const persistedTeamMemberId = teamMemberId.trim();
  if (!persistedTeamMemberId) throw new Error('Salve o responsável antes de enviar o convite.');
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Informe um e-mail válido.');
  }
  if (!normalizedName) throw new Error('Informe o nome da pessoa convidada.');

  const { error } = await supabase.functions.invoke('invite-staff', {
    body: {
      email: normalizedEmail,
      name: normalizedName,
      team_member_id: persistedTeamMemberId,
    },
  });
  if (error) throwServiceError(error, 'Não foi possível enviar o convite.');
}
