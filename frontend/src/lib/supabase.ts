import { createClient } from '@supabase/supabase-js';
import { resolveSupabaseConfig } from './supabaseConfig';

const config = resolveSupabaseConfig(import.meta.env);

export const supabase = createClient(config.url, config.anonKey);
