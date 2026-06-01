import { GoogleGenAI } from '@google/genai';
import { supabase, agentSecret } from './supabase';
import type { HistoryEntry } from './storage';

const MEMORY_MODEL = process.env.GEMINI_MEMORY_MODEL ?? 'gemini-2.5-flash';
const EXTRACT_EVERY_N_TURNS = 3;

let _client: GoogleGenAI | null = null;
function client(): GoogleGenAI {
  if (_client) return _client;
  _client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  return _client;
}

export type Memory = {
  fact: string;
  category?: 'identity' | 'preference' | 'context' | 'goal' | 'relationship' | 'history';
  importance?: number;
};

export type Profile = {
  display_name?: string;
  email?: string;
  message_count: number;
  first_seen_at?: string;
};

// ===== READ: load memories for a phone =====
export async function loadMemories(phone: string, limit = 30): Promise<Memory[]> {
  const { data, error } = await supabase().rpc('whatsapp_load_memories', {
    p_secret: agentSecret(),
    p_phone: phone,
    p_limit: limit
  });
  if (error) {
    console.error('[memory] load failed:', error);
    return [];
  }
  return Array.isArray(data) ? (data as Memory[]) : [];
}

// ===== READ: load profile =====
export async function loadProfile(phone: string): Promise<Profile | null> {
  const { data, error } = await supabase().rpc('whatsapp_load_profile', {
    p_secret: agentSecret(),
    p_phone: phone
  });
  if (error) {
    console.error('[memory] profile load failed:', error);
    return null;
  }
  return (data as Profile | null) ?? null;
}

// ===== Increment message count (upsert profile) =====
export async function recordTurn(phone: string): Promise<number> {
  const { data, error } = await supabase().rpc('whatsapp_record_turn', {
    p_secret: agentSecret(),
    p_phone: phone
  });
  if (error) {
    console.error('[memory] record turn failed:', error);
    return 0;
  }
  return Number(data ?? 0);
}

// ===== Render memories into a system-prompt-friendly block =====
export function renderMemoriesForPrompt(
  memories: Memory[],
  profile: Profile | null
): string {
  if (memories.length === 0 && !profile?.display_name) return '';

  const lines: string[] = ['## זיכרון לטווח ארוך על המשתמש הזה'];
  if (profile?.display_name) lines.push(`- שם: ${profile.display_name}`);
  if (profile?.email) lines.push(`- אימייל: ${profile.email}`);

  if (memories.length > 0) {
    lines.push('');
    lines.push('עובדות והעדפות שאתה זוכר:');
    for (const m of memories.slice(0, 25)) {
      const tag = m.category ? `[${m.category}] ` : '';
      lines.push(`- ${tag}${m.fact}`);
    }
  }

  lines.push('');
  lines.push('השתמש במידע באופן טבעי כשרלוונטי — אל תזכיר במפורש "אני זוכר ש..." אלא אם זה מתבקש.');
  return lines.join('\n');
}

// ===== EXTRACT: distill new memories from recent conversation =====
const EXTRACTION_PROMPT = `אתה מנוע חילוץ זיכרון לסוכן וואטסאפ של עמיחי שקל.
מהשיחה האחרונה — תזהה עובדות חדשות, חשובות וקבועות על המשתמש שצריך לזכור לטווח ארוך.

חוקים:
- רק עובדות שיש סיכוי שיהיו רלוונטיות בשיחות עתידיות.
- בלי טריוויאליות (כמו "המשתמש שאל אם יש פגישה" — זה רגעי).
- כן: שם, מקצוע, חברה, תחומי עניין, העדפות זמן, יחסים עם עמיחי, מטרות, תאריכים אישיים, פרויקטים, מועדפים.
- כתוב בעברית, גוף שלישי, משפטים קצרים. דוגמה: "דני הוא מפתח Full Stack ב-Wix שמתעניין בסוכני AI."
- כל עובדה כקטגוריה: identity / preference / context / goal / relationship / history.
- importance: 1 (טריוויאלי) - 10 (קריטי).
- אם אין שום דבר חדש לזכור — החזר רשימה ריקה.

החזר JSON בפורמט:
{ "memories": [ {"fact": "...", "category": "identity", "importance": 8}, ... ] }
`;

export async function extractAndSaveMemories(
  phone: string,
  recentHistory: HistoryEntry[]
): Promise<number> {
  if (recentHistory.length < 2) return 0;
  const window = recentHistory.slice(-12);

  const transcript = window
    .map((entry) => {
      const text = entry.parts
        .map((p) => {
          if ('text' in p) return p.text;
          if ('functionCall' in p) return `[tool call: ${p.functionCall.name}]`;
          if ('functionResponse' in p) return `[tool response]`;
          return '';
        })
        .filter(Boolean)
        .join(' ');
      return `${entry.role === 'user' ? 'משתמש' : 'בוט'}: ${text}`;
    })
    .filter(Boolean)
    .join('\n');

  if (!transcript.trim()) return 0;

  let parsed: { memories?: Memory[] };
  try {
    const response = await client().models.generateContent({
      model: MEMORY_MODEL,
      contents: [{ role: 'user', parts: [{ text: transcript }] }],
      config: {
        systemInstruction: EXTRACTION_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            memories: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  fact: { type: 'STRING' },
                  category: { type: 'STRING' },
                  importance: { type: 'NUMBER' }
                },
                required: ['fact']
              }
            }
          }
        }
      }
    });
    const text = (response as { text?: string }).text ?? '{}';
    parsed = JSON.parse(text);
  } catch (err) {
    console.error('[memory] extraction failed:', err);
    return 0;
  }

  const memories = (parsed.memories ?? []).filter((m) => m && m.fact && m.fact.length > 3);
  if (memories.length === 0) return 0;

  const { data, error } = await supabase().rpc('whatsapp_save_memories', {
    p_secret: agentSecret(),
    p_phone: phone,
    p_memories: memories
  });
  if (error) {
    console.error('[memory] save failed:', error);
    return 0;
  }
  const inserted = Number(data ?? 0);
  if (inserted > 0) console.log(`[memory] saved ${inserted} new memories for ${phone}`);
  return inserted;
}

export function shouldExtractMemories(messageCount: number): boolean {
  return messageCount > 0 && messageCount % EXTRACT_EVERY_N_TURNS === 0;
}
