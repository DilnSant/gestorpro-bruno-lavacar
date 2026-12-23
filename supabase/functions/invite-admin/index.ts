import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createInviteAdminHandler } from './handler.ts';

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

const handler = createInviteAdminHandler({
  authenticate: async (token) => {
    const { data, error } = await adminClient.auth.getUser(token);
    if (error) {
      if (error.status === 401) return null;
      throw error;
    }
    return data.user ? { id: data.user.id } : null;
  },
  getProfile: async (userId) => {
    const { data, error } = await adminClient.from('profiles').select('role').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data;
  },
  companyExists: async (companyId) => {
    const { data, error } = await adminClient.from('Company').select('id').eq('id', companyId).maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },
  inviteUser: async (email, name, redirectTo) => {
    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { display_name: name }, redirectTo,
    });
    if (error) throw error;
    if (!data.user) throw new Error('Supabase Auth did not return the invited user.');
    return { id: data.user.id };
  },
  createProfile: async (profile) => {
    const { error } = await adminClient.from('profiles').insert(profile);
    if (error) throw error;
  },
  deleteInvitedUser: async (userId) => {
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    if (error) throw error;
  },
  reportError: (stage, error) => {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unexpected';
    console.error('invite-admin failed', stage, code);
  },
});

Deno.serve(handler);
