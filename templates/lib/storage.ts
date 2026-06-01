import { localStorage } from './storage-local';
import { upstashStorage } from './storage-upstash';
import { supabaseStorage } from './storage-supabase';

export type HistoryPart =
  | { text: string }
  | { functionCall: { name: string; args: Record<string, unknown> } }
  | {
      functionResponse: {
        name: string;
        response: Record<string, unknown>;
      };
    };

export type HistoryEntry = {
  role: 'user' | 'model';
  parts: HistoryPart[];
};

export interface Storage {
  load(phone: string): Promise<HistoryEntry[]>;
  save(phone: string, history: HistoryEntry[]): Promise<void>;
}

const driver = (process.env.STORAGE_DRIVER ?? 'local').toLowerCase();
export const storage: Storage =
  driver === 'supabase' ? supabaseStorage :
  driver === 'upstash' ? upstashStorage :
  localStorage;

export const MAX_TURNS = 15; // short-term memory window

export function trimHistory(history: HistoryEntry[]): HistoryEntry[] {
  if (history.length <= MAX_TURNS * 2) return history;
  return history.slice(-MAX_TURNS * 2);
}
