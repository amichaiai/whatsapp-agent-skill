import crypto from 'crypto';

const BASE = 'https://api.kapso.ai/meta/whatsapp/v24.0';

export async function sendText(to: string, body: string): Promise<void> {
  const apiKey = process.env.KAPSO_API_KEY;
  const phoneId = process.env.KAPSO_PHONE_NUMBER_ID;
  if (!apiKey || !phoneId) {
    throw new Error('KAPSO_API_KEY or KAPSO_PHONE_NUMBER_ID is missing');
  }

  const res = await fetch(`${BASE}/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { body }
    })
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`Kapso send failed: ${res.status} ${text}`);
  }
}

export function verifySignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.KAPSO_WEBHOOK_SECRET;
  if (!secret) {
    console.warn('KAPSO_WEBHOOK_SECRET not set — skipping signature verification');
    return true;
  }
  if (!signature) return false;

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signature.replace(/^sha256=/, '');

  try {
    const a = Buffer.from(provided, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export type IncomingMessage = {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
};

// Normalize "972..." to "+972..." (E.164)
function normalizeFrom(raw: string): string {
  if (!raw) return raw;
  return raw.startsWith('+') ? raw : `+${raw}`;
}

export function extractTextMessages(payload: unknown): IncomingMessage[] {
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;

  // Kapso v2 format: { message: {...}, conversation: {...} }
  const single = p.message as IncomingMessage | undefined;
  if (single && typeof single === 'object') {
    if (single.type === 'text' && single.text?.body) {
      return [{ ...single, from: normalizeFrom(single.from) }];
    }
    return [];
  }

  // Meta-style format: { messages: [...] }
  const arr = p.messages as IncomingMessage[] | undefined;
  if (Array.isArray(arr)) {
    return arr
      .filter((m) => m.type === 'text' && m.text?.body)
      .map((m) => ({ ...m, from: normalizeFrom(m.from) }));
  }

  return [];
}
