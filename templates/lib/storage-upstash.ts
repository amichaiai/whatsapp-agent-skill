import type { HistoryEntry, Storage } from './storage';

const TTL_SECONDS = 60 * 60 * 24; // 24h
const URL = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

function key(phone: string): string {
  return `chat:${phone}`;
}

async function call(command: (string | number)[]): Promise<unknown> {
  if (!URL || !TOKEN) {
    throw new Error('Upstash not configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN');
  }
  const res = await fetch(URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(command)
  });
  if (!res.ok) {
    throw new Error(`Upstash error: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

export const upstashStorage: Storage = {
  async load(phone) {
    const result = (await call(['GET', key(phone)])) as string | null;
    if (!result) return [];
    try {
      return JSON.parse(result) as HistoryEntry[];
    } catch {
      return [];
    }
  },
  async save(phone, history) {
    await call(['SET', key(phone), JSON.stringify(history), 'EX', TTL_SECONDS]);
  }
};
