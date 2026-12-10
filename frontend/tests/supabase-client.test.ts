import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveSupabaseConfig } from '../src/lib/supabaseConfig';

describe('Supabase browser client', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
  });

  it('rejects startup when the public URL or key is missing', async () => {
    await expect(import('../src/lib/supabase')).rejects.toThrow(
      'VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY são obrigatórias.',
    );
  });

  it('exports a client configured with the supplied public URL', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://bruno-lavacar.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key-for-test');

    const { supabase } = await import('../src/lib/supabase');

    expect(supabase.supabaseUrl).toBe('https://bruno-lavacar.supabase.co');
    expect(supabase.auth).toBeDefined();
  });

  it('rejects malformed or insecure non-local URLs', async () => {
    const anonKey = 'public-anon-key-for-test';

    expect(() =>
      resolveSupabaseConfig({
        VITE_SUPABASE_URL: 'not-a-url',
        VITE_SUPABASE_ANON_KEY: anonKey,
      }),
    ).toThrow('VITE_SUPABASE_URL deve ser uma URL válida.');

    expect(() =>
      resolveSupabaseConfig({
        VITE_SUPABASE_URL: 'http://supabase.example.com',
        VITE_SUPABASE_ANON_KEY: anonKey,
      }),
    ).toThrow('VITE_SUPABASE_URL deve usar HTTPS.');
  });
});
