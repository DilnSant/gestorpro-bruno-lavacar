import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createUploadFileHandler } from './handler.ts';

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

const supabaseUrl = requiredEnvironment('SUPABASE_URL');
const anonKey = requiredEnvironment('SUPABASE_ANON_KEY');
const adminClient = createClient(supabaseUrl, serviceSecret(), {
  auth: { autoRefreshToken: false, persistSession: false },
});

function callerClient(token: string) {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const handler = createUploadFileHandler({
  authenticate: async (token) => {
    const { data, error } = await adminClient.auth.getUser(token);
    if (error) {
      if (error.status === 401) return null;
      throw error;
    }
    return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
  },
  getProfile: async (userId) => {
    const { data, error } = await adminClient
      .from('profiles')
      .select('role,company_id,is_active')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data ?? null;
  },
  getCompany: async (companyId, token) => {
    const { data, error } = await callerClient(token)
      .from('Company')
      .select('id')
      .eq('id', companyId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  getNote: async (noteId, token) => {
    const { data, error } = await callerClient(token)
      .from('Note')
      .select('company_id')
      .eq('id', noteId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  uploadObject: async (path, bytes, mime, token) => {
    const { error } = await callerClient(token)
      .storage
      .from('bruno-private')
      .upload(path, new Blob([bytes], { type: mime }), {
        contentType: mime,
        upsert: false,
      });
    if (error) throw error;
  },
  reportError: (stage, error) => {
    const code = isErrorWithCode(error) ? error.code : 'unexpected';
    console.error('upload-file failed', stage, code);
  },
});

function isErrorWithCode(error: unknown): error is { code: string } {
  return typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string';
}

Deno.serve(handler);
