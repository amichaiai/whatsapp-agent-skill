import { promises as fs } from 'fs';
import path from 'path';
import type { HistoryEntry, Storage } from './storage';

const FILE_PATH = path.join('/tmp', 'chat-history.json');
const memory = new Map<string, HistoryEntry[]>();
let loaded = false;

async function loadFromDisk(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await fs.readFile(FILE_PATH, 'utf8');
    const data = JSON.parse(raw) as Record<string, HistoryEntry[]>;
    for (const [phone, history] of Object.entries(data)) {
      memory.set(phone, history);
    }
  } catch {
    // file may not exist yet — that's fine
  }
}

async function flushToDisk(): Promise<void> {
  const obj: Record<string, HistoryEntry[]> = {};
  for (const [phone, history] of memory) obj[phone] = history;
  try {
    await fs.writeFile(FILE_PATH, JSON.stringify(obj), 'utf8');
  } catch (err) {
    console.error('storage-local: flush failed', err);
  }
}

export const localStorage: Storage = {
  async load(phone) {
    await loadFromDisk();
    return memory.get(phone) ?? [];
  },
  async save(phone, history) {
    await loadFromDisk();
    memory.set(phone, history);
    await flushToDisk();
  }
};
