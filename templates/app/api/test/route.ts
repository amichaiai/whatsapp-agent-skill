import { NextResponse } from 'next/server';
import { handleMessage } from '@/lib/gemini';
import { identify } from '@/lib/role';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Local-testing endpoint — bypasses Kapso so you can talk to the agent
 * without WhatsApp.
 *
 * GET  /api/test?phone=+972501234567&text=מה%20יש%20לי%20ביומן
 * POST /api/test  { "phone": "+972501234567", "text": "..." }
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const phone = url.searchParams.get('phone') ?? '+972500000000';
  const text = url.searchParams.get('text') ?? 'מה יש לי ביומן השבוע?';
  return run(phone, text);
}

export async function POST(request: Request) {
  const body = (await request.json()) as { phone?: string; text?: string };
  const phone = body.phone ?? '+972500000000';
  const text = body.text ?? '';
  if (!text) return NextResponse.json({ error: 'text is required' }, { status: 400 });
  return run(phone, text);
}

async function run(phone: string, text: string) {
  try {
    const role = identify(phone);
    const reply = await handleMessage({ phone, text, role });
    return NextResponse.json({ phone, role, text, reply });
  } catch (err) {
    return NextResponse.json(
      { error: 'agent_failed', message: String((err as Error).message ?? err) },
      { status: 500 }
    );
  }
}
