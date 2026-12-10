import { createClient } from '@supabase/supabase-js';
import { resolveSupabaseConfig } from './supabaseConfig';
import type { Database } from './database.types';

const config = resolveSupabaseConfig(import.meta.env);

export const supabase = createClient<Database>(config.url, config.anonKey);
