# Gemini API Reference (for WhatsApp Agent Skill)

## Stack

- **SDK:** `@google/genai` (the new official SDK; legacy `@google/generative-ai` is deprecated)
- **Model:** `gemini-3.1-flash-lite` (production-ready, Hebrew quality good, fast, cheap)
- **Install:** `npm install @google/genai`

```bash
npm install @google/genai
```

```typescript
import { GoogleGenAI } from '@google/genai';
const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
```

---

## Function calling — schema syntax

Gemini uses **uppercase** type names (`OBJECT`, `STRING`, `NUMBER`, `ARRAY`, `BOOLEAN`, `INTEGER`):

```javascript
const declarations = [
  {
    name: 'create_calendar_event',
    description: 'Create a calendar event. Use ONLY for in-person meetings.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Event title' },
        start: { type: 'STRING', description: 'ISO 8601 with TZ offset' },
        end: { type: 'STRING' },
        attendee_emails: {
          type: 'ARRAY',
          items: { type: 'STRING' }
        }
      },
      required: ['title', 'start', 'end']
    }
  }
];
```

**Tip:** Be explicit in `description` — Gemini chooses tools based on it. For multiple similar tools, add `⚠️ USE ONLY FOR X. NEVER use for Y — for Y use other_tool` to disambiguate.

---

## Multi-turn chat with tool use

`contents` array uses roles `'user'` and `'model'` (not `'assistant'`). Parts can be `{ text }`, `{ functionCall }`, or `{ functionResponse }`.

```typescript
const contents = [
  { role: 'user', parts: [{ text: 'מה יש לי ביומן היום?' }] },
  // After model decides to call a tool:
  {
    role: 'model',
    parts: [{
      functionCall: { name: 'list_calendar_events', args: { time_min: '...', time_max: '...' } }
    }]
  },
  // We feed the result back as a 'user' turn:
  {
    role: 'user',
    parts: [{
      functionResponse: {
        name: 'list_calendar_events',
        response: { events: [...] }
      }
    }]
  }
];
```

---

## Complete agent loop (production-ready)

```typescript
import { GoogleGenAI } from '@google/genai';

const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MAX_ITERATIONS = 6;

async function handleMessage(userText: string, history: any[] = []) {
  history.push({ role: 'user', parts: [{ text: userText }] });

  let iteration = 0;
  while (iteration++ < MAX_ITERATIONS) {
    const response = await client.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: history,
      config: {
        tools: [{ functionDeclarations: declarations }],
        systemInstruction: SYSTEM_PROMPT
      }
    });

    const fnCalls = response.functionCalls ?? [];

    if (fnCalls.length === 0) {
      const text = response.text ?? '';
      history.push({ role: 'model', parts: [{ text }] });
      return text;
    }

    // Append the model's tool-call turn
    history.push({
      role: 'model',
      parts: fnCalls.map((fc: any) => ({
        functionCall: { name: fc.name, args: fc.args ?? {} }
      }))
    });

    // Execute tools (parallel-safe)
    const results = await Promise.all(
      fnCalls.map(async (fc: any) => {
        try {
          const out = await executeTool(fc.name, fc.args ?? {});
          return { name: fc.name, response: out };
        } catch (err: any) {
          return {
            name: fc.name,
            response: { error: 'tool_failed', message: String(err.message ?? err) }
          };
        }
      })
    );

    history.push({
      role: 'user',
      parts: results.map(r => ({ functionResponse: r }))
    });
  }

  return 'מצטער, נתקעתי בלולאה. נסה לנסח שוב.';
}
```

**Notes:**
- **Always cap iterations** (`MAX_ITERATIONS = 5–6`). Without a cap, a buggy tool can spin forever.
- **Catch tool errors and feed them back** as `{error: ...}` — Gemini will explain to the user.
- **Multiple parallel tool calls** in one turn are normal (`fnCalls` can have several entries). Execute all, push all responses back as one user turn with multiple `functionResponse` parts.

---

## System Instructions

Pass via `config.systemInstruction`:

```typescript
config: {
  systemInstruction: 'אתה הבוט של עמיחי. ענה בעברית, קצר וישיר.',
  tools: [{ functionDeclarations: declarations }]
}
```

For long instructions, use a multi-line template literal stored in `lib/prompts.ts`.

---

## Hebrew

- Quality: good for chat. Use sparingly mixed with English keywords (tool names, dates) — Gemini handles fine.
- TTS: not supported (irrelevant for WhatsApp text).
- RTL: handled automatically.
- Always include `"ענה בעברית בלבד"` in system prompt.

---

## Pricing (May 2026)

**Gemini Flash Lite 3.1:** ~$0.50/1M input, ~$3/1M output tokens. Free tier with rate limits.

For ~500 tokens per WhatsApp turn × 1,000 messages/day ≈ **$15/month** at scale. Free tier covers light usage.

---

## Streaming vs non-streaming

WhatsApp doesn't stream (you send one full reply). Use `generateContent`, not `streamGenerateContent`.

---

## Common gotchas

| Symptom | Cause | Fix |
|---|---|---|
| `response.text` is empty | Model hit safety block | Check `response.candidates[0].finishReason` |
| Wrong tool called | Tool descriptions ambiguous | Add `⚠️ USE ONLY FOR X` to descriptions |
| Loops forever | No iteration cap | Add `while (i++ < 6)` |
| Tool args have wrong types | Gemini sometimes returns numeric strings | Cast: `Number(args.x)` |
| No `functionCalls` despite obvious need | System prompt didn't guide model to use tools | Make rules explicit in prompt |
