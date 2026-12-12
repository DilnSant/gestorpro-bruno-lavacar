import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createInviteStaffHandler } from './handler.ts';

type SecretKeySet = { default?: unknown };

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required Edge Function configuration: ${name}`);
  return value;
}

function serviceSecret() {
  const keys = JSON.parse(requiredEnvironment('SUPABASE_SECRET_KEYS')) as SecretKeySet;
  if (typeof keys.default !== 'string' || !keys.default) {
    throw new Error('The default Supabase secret key is unavailable.');
  }
  return keys.default;
}

const adminClient = createClient(
  requiredEnvironment('SUPABASE_URL'),
  serviceSecret(),
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const handler = createInviteStaffHandler({
  authenticate: async (token) => {
    const { data, error } = await adminClient.auth.getUser(token);
    if (error) {
      if (error.status === 401) return null;
      throw error;
    }
    return data.user ? { id: data.user.id } : null;
  },
  getProfile: async (userId) => {
    const { data, error } = await adminClient
      .from('profiles')
      .select('role,company_id')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  inviteUser: async (email, name, redirectTo) => {
    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { display_name: name },
      redirectTo,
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
    const code = isErrorWithCode(error) ? error.code : 'unexpected';
    console.error('invite-staff failed', stage, code);
  },
});

function isErrorWithCode(error: unknown): error is { code: string } {
  return typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string';
}

Deno.serve(handler);
