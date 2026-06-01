import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let _client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.SUPABASE_URL;
  // Support both new "publishable" key and legacy anon JWT
  const key = process.env.SUPABASE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL or SUPABASE_KEY is not set');
  }
  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return _client;
}

export function agentSecret(): string {
  const secret = process.env.SUPABASE_AGENT_SECRET;
  if (!secret) throw new Error('SUPABASE_AGENT_SECRET is not set');
  return secret;
}
