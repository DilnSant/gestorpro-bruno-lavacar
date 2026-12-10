export type SupabasePublicConfig = {
  url: string;
  anonKey: string;
};

export function resolveSupabaseConfig(
  env: Partial<ImportMetaEnv>,
): SupabasePublicConfig {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error('VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY são obrigatórias.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('VITE_SUPABASE_URL deve ser uma URL válida.');
  }

  const isLocalHttp =
    parsedUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
  if (parsedUrl.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('VITE_SUPABASE_URL deve usar HTTPS.');
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('VITE_SUPABASE_URL não pode conter credenciais.');
  }

  return { url: parsedUrl.toString().replace(/\/$/, ''), anonKey };
}
