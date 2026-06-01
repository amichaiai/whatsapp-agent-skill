import { NextResponse } from 'next/server';
import { extractTextMessages, sendText, verifySignature } from '@/lib/kapso';
import { identify } from '@/lib/role';
import { check as rateLimitCheck } from '@/lib/ratelimit';
import { handleMessage } from '@/lib/gemini';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({ ok: true, service: 'whatsapp-agent' });
}

export async function POST(request: Request) {
  console.log('[whatsapp] POST received');
  const rawBody = await request.text();
  const signature = request.headers.get('x-webhook-signature');
  console.log(`[whatsapp] body bytes=${rawBody.length} sig=${signature?.slice(0, 16) ?? 'NONE'}`);

  if (!verifySignature(rawBody, signature)) {
    console.warn('[whatsapp] signature verification FAILED');
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    console.error('[whatsapp] invalid JSON');
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  // Log structure summary for debugging
  try {
    const top = Object.keys(payload as Record<string, unknown>);
    console.log(`[whatsapp] payload top-level keys: ${top.join(',')}`);
    console.log(`[whatsapp] full payload: ${JSON.stringify(payload).slice(0, 1500)}`);
  } catch {}

  const messages = extractTextMessages(payload);
  console.log(`[whatsapp] extracted ${messages.length} text messages`);

  if (messages.length === 0) {
    return NextResponse.json({ ok: true, processed: 0 });
  }

  // Process synchronously — Vercel kills background promises after response is sent.
  // Kapso allows up to ~30s, our maxDuration is 60s.
  await Promise.all(
    messages.map(async (msg) => {
      try {
        await processMessage(msg.from, msg.text!.body);
      } catch (err) {
        console.error(`[whatsapp] processMessage error for ${msg.from}:`, err);
      }
    })
  );

  return NextResponse.json({ ok: true, processed: messages.length });
}

async function processMessage(phone: string, text: string): Promise<void> {
  const role = identify(phone);
  console.log(`[whatsapp] inbound from=${phone} role=${role} text="${text.slice(0, 80)}"`);

  const rl = rateLimitCheck(phone);
  if (!rl.allowed) {
    const minutes = Math.ceil(rl.resetIn / 60_000);
    await sendText(
      phone,
      `הגעת למגבלת ההודעות לשעה. נסה שוב בעוד כ-${minutes} דקות 🙏`
    );
    return;
  }

  try {
    const reply = await handleMessage({ phone, text, role });
    console.log(`[whatsapp] reply to ${phone}: "${reply.slice(0, 80)}"`);
    await sendText(phone, reply);
    console.log(`[whatsapp] reply sent to ${phone}`);
  } catch (err) {
    console.error(`[whatsapp] handleMessage error:`, err);
    await sendText(
      phone,
      'הייתה תקלה זמנית בעיבוד הבקשה. נסה שוב בעוד כמה דקות 🙏'
    );
  }
}
