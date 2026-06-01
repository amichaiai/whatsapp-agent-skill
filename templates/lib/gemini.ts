import { GoogleGenAI } from '@google/genai';
import { waitUntil } from '@vercel/functions';
import { storage, trimHistory, type HistoryEntry } from './storage';
import type { Role } from './role';
import { declarationsFor, executeTool } from './tools';
import { OWNER_PROMPT } from './prompts';
import {
  loadMemories,
  loadProfile,
  recordTurn,
  renderMemoriesForPrompt,
  extractAndSaveMemories,
  shouldExtractMemories
} from './memory';

const MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite';
const MAX_ITERATIONS = 6;

let _client: GoogleGenAI | null = null;
function client(): GoogleGenAI {
  if (_client) return _client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
  _client = new GoogleGenAI({ apiKey });
  return _client;
}

type FunctionCall = { name: string; args: Record<string, unknown> };

export async function handleMessage(args: {
  phone: string;
  text: string;
  role: Role;
}): Promise<string> {
  const { phone, text, role } = args;
  const history: HistoryEntry[] = await storage.load(phone);
  history.push({ role: 'user', parts: [{ text }] });

  const tools = [{ functionDeclarations: declarationsFor(role) as unknown as Record<string, unknown>[] }];

  // Inject long-term memory + profile into the system prompt
  const memoryEnabled = (process.env.STORAGE_DRIVER ?? '').toLowerCase() === 'supabase';
  let systemInstruction = OWNER_PROMPT;
  if (memoryEnabled) {
    try {
      const [memories, profile] = await Promise.all([loadMemories(phone), loadProfile(phone)]);
      const memoryBlock = renderMemoriesForPrompt(memories, profile);
      if (memoryBlock) {
        systemInstruction = `${OWNER_PROMPT}\n\n---\n\n${memoryBlock}`;
      }
    } catch (err) {
      console.error('[gemini] memory load failed (continuing without):', err);
    }
  }

  let iterations = 0;
  while (iterations++ < MAX_ITERATIONS) {
    const response = await client().models.generateContent({
      model: MODEL,
      contents: history as unknown as Record<string, unknown>[],
      config: {
        tools,
        systemInstruction
      }
    });

    const fnCalls = (response as { functionCalls?: FunctionCall[] }).functionCalls ?? [];

    if (fnCalls.length === 0) {
      const finalText = (response as { text?: string }).text ?? '';
      if (!finalText.trim()) {
        // Some safety blocks return empty text
        const blocked = '⚠️ לא הצלחתי לנסח תשובה. נסה לנסח שוב.';
        history.push({ role: 'model', parts: [{ text: blocked }] });
        await storage.save(phone, trimHistory(history));
        return blocked;
      }
      history.push({ role: 'model', parts: [{ text: finalText }] });
      await storage.save(phone, trimHistory(history));

      // Long-term memory: profile bookkeeping + extraction
      if (memoryEnabled) {
        try {
          const turn = await recordTurn(phone);
          if (shouldExtractMemories(turn)) {
            // Vercel-aware background work — survives the response being sent
            const historySnapshot = [...history];
            try {
              waitUntil(
                extractAndSaveMemories(phone, historySnapshot).catch((err) =>
                  console.error('[gemini] memory extract failed:', err)
                )
              );
            } catch {
              // Outside of Vercel runtime (e.g., local dev) — await directly
              await extractAndSaveMemories(phone, historySnapshot).catch((err) =>
                console.error('[gemini] memory extract failed:', err)
              );
            }
          }
        } catch (err) {
          console.error('[gemini] recordTurn failed:', err);
        }
      }
      return finalText;
    }

    console.log(`[gemini] iter=${iterations} fnCalls=${fnCalls.map((f) => f.name).join(',')}`);

    // Append the model's function-call turn
    history.push({
      role: 'model',
      parts: fnCalls.map((fc) => ({ functionCall: { name: fc.name, args: fc.args ?? {} } }))
    });

    // Execute all tool calls in parallel
    const results = await Promise.all(
      fnCalls.map(async (fc) => {
        try {
          const out = await executeTool(fc.name, fc.args ?? {}, { role, phone });
          console.log(`[gemini] tool=${fc.name} ok=${!('error' in out)} keys=${Object.keys(out).join(',')}`);
          return { name: fc.name, response: out };
        } catch (err) {
          console.error(`[gemini] tool=${fc.name} threw:`, err);
          return {
            name: fc.name,
            response: { error: 'tool_failed', message: String((err as Error).message ?? err) }
          };
        }
      })
    );

    history.push({
      role: 'user',
      parts: results.map((r) => ({ functionResponse: r }))
    });
  }

  const fallback = 'מצטער, נתקעתי בלולאה. נסה לנסח את הבקשה שוב.';
  history.push({ role: 'model', parts: [{ text: fallback }] });
  await storage.save(phone, trimHistory(history));
  return fallback;
}
