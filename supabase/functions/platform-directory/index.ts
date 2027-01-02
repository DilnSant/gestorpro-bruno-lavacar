import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createPlatformDirectoryHandler, type AuthUser } from './handler.ts';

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

const handler = createPlatformDirectoryHandler({
  authenticate: async (token) => {
    const { data, error } = await adminClient.auth.getUser(token);
    if (error) {
      if (error.status === 401) return null;
      throw error;
    }
    return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
  },
  getProfile: async (userId) => {
    const { data, error } = await adminClient.from('profiles').select('id,display_name,role,company_id,is_active').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data ?? null;
  },
  listProfiles: async () => {
    const { data, error } = await adminClient.from('profiles').select('id,display_name,role,company_id,is_active').eq('role', 'company_admin');
    if (error) throw error;
    return data ?? [];
  },
  listCompanies: async () => {
    const { data, error } = await adminClient.from('Company').select('id,name');
    if (error) throw error;
    return data ?? [];
  },
  listAuthUsers: async () => {
    const users: AuthUser[] = [];
    for (let page = 1; ; page += 1) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      users.push(...data.users);
      if (data.users.length < 1000) return users;
    }
  },
  getTargetProfile: async (userId) => {
    const { data, error } = await adminClient.from('profiles').select('id,display_name,role,company_id,is_active').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data ?? null;
  },
  updateProfile: async (userId, changes) => {
    const { data, error } = await adminClient.from('profiles').update(changes).eq('id', userId).eq('role', 'company_admin').select('id').maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },
});

Deno.serve(handler);
