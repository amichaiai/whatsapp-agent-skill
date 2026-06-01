import type { HistoryEntry, Storage } from './storage';
import { supabase, agentSecret } from './supabase';

const KEEP_TURNS = 15; // short-term memory window

export const supabaseStorage: Storage = {
  async load(phone: string): Promise<HistoryEntry[]> {
    const { data, error } = await supabase().rpc('whatsapp_load_history', {
      p_secret: agentSecret(),
      p_phone: phone,
      p_limit: KEEP_TURNS * 2
    });

    if (error) {
      console.error('[supabase] load history failed:', error);
      return [];
    }
    if (!Array.isArray(data)) return [];

    return data.map((row: { role: string; parts: unknown }) => ({
      role: row.role as 'user' | 'model',
      parts: row.parts as HistoryEntry['parts']
    }));
  },

  async save(phone: string, history: HistoryEntry[]): Promise<void> {
    if (history.length === 0) return;

    const { error } = await supabase().rpc('whatsapp_save_history', {
      p_secret: agentSecret(),
      p_phone: phone,
      p_entries: history,
      p_keep_turns: KEEP_TURNS * 2
    });

    if (error) console.error('[supabase] save history failed:', error);
  }
};
