import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createInviteStaffHandler, type InviteBranding } from './handler.ts';
import { type InvitationReservation } from '../_shared/invitation-workflow.ts';
import { createAndInviteAuthIdentity } from '../_shared/auth-invitation.ts';

type SecretKeySet = { default?: unknown };
function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required Edge Function configuration: ${name}`);
  return value;
}
function serviceSecret() {
  const keys = JSON.parse(requiredEnvironment('SUPABASE_SECRET_KEYS')) as SecretKeySet;
  if (typeof keys.default !== 'string' || !keys.default) throw new Error('The default Supabase secret key is unavailable.');
  return keys.default;
}

const adminClient = createClient(requiredEnvironment('SUPABASE_URL'), serviceSecret(), {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function rpcBoolean(name: string, args: Record<string, unknown>) {
  const { data, error } = await adminClient.rpc(name, args);
  if (error) throw error;
  return data === true;
}

async function getCompanyBranding(companyId: string): Promise<InviteBranding | null> {
  const { data, error } = await adminClient.from('Company')
    .select('id,name,logo_storage_key')
    .eq('id', companyId)
    .eq('status', 'active')
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  let logoUrl: string | null = null;
  if (data.logo_storage_key) {
    const signed = await adminClient.storage.from('bruno-private').createSignedUrl(data.logo_storage_key, 604800);
    if (signed.error) throw signed.error;
    logoUrl = signed.data?.signedUrl ?? null;
  }
  return {
    company_name: data.name,
    company_logo_storage_key: data.logo_storage_key,
    company_logo_url: logoUrl,
  };
}

const handler = createInviteStaffHandler({
  authenticate: async (token) => {
    const { data, error } = await adminClient.auth.getUser(token);
    if (error) {
      if (error.status === 401) return null;
      throw error;
    }
    return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
  },
  getProfile: async (userId) => {
    const { data, error } = await adminClient.from('profiles')
      .select('role,is_active').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data ?? null;
  },
  getCompany: getCompanyBranding,
  reserve: async (actorUserId, email, teamMemberId) => {
    const { data, error } = await adminClient.rpc('reserve_invitation', {
      p_actor_user_id: actorUserId,
      p_operation_kind: 'staff',
      p_email: email,
      p_team_member_id: teamMemberId,
      p_target_company_id: null,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row ? row as InvitationReservation : null;
  },
  markAuthStarted: (operationToken) => rpcBoolean('mark_invitation_auth_started', {
    p_operation_token: operationToken,
  }),
  inviteUser: async (email, name, redirectTo, branding, operationToken) => {
    return createAndInviteAuthIdentity(adminClient.auth.admin, {
      email,
      name,
      redirectTo,
      metadata: branding,
      operationToken,
    });
  },
  recordAuthResult: (operationToken, authUserId, identitySource) => rpcBoolean('record_invitation_auth_result', {
    p_operation_token: operationToken,
    p_auth_user_id: authUserId,
    p_identity_source: identitySource,
  }),
  finalize: (operationToken, authUserId, displayName) => rpcBoolean('finalize_staff_invitation', {
    p_operation_token: operationToken,
    p_auth_user_id: authUserId,
    p_display_name: displayName,
  }),
  verifyFinalized: (operationToken, authUserId) => rpcBoolean('verify_invitation_finalized', {
    p_operation_token: operationToken,
    p_auth_user_id: authUserId,
  }),
  release: async (operationToken, authIdentityAbsent, stage) => {
    const { data, error } = await adminClient.rpc('release_invitation_reservation', {
      p_operation_token: operationToken,
      p_auth_identity_absent: authIdentityAbsent,
      p_failure_stage: stage,
    });
    if (error) throw error;
    if (data !== true) throw new Error('Invitation reservation was not released.');
  },
  markReconciliation: async (operationToken, stage, code, authUserId) => {
    const { data, error } = await adminClient.rpc('mark_invitation_reconciliation', {
      p_operation_token: operationToken,
      p_failure_stage: stage,
      p_failure_code: code,
      p_auth_user_id: authUserId ?? null,
    });
    if (error) throw error;
    if (data !== true) throw new Error('Invitation reservation could not be marked for reconciliation.');
  },
  reportError: (stage, error) => {
    const code = typeof error === 'object' && error !== null && 'code' in error
      && typeof error.code === 'string' ? error.code : 'unexpected';
    console.error('invite-staff failed', stage, code);
  },
});

Deno.serve(handler);
