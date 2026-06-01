[![skills.sh](https://skills.sh/b/amichaiai/whatsapp-agent-skill)](https://skills.sh/amichaiai/whatsapp-agent-skill)

# WhatsApp Agent Builder

סקיל שבונה ופורס **אוטומטית** סוכן וואטסאפ חכם בעברית — מקצה לקצה, בלי לגעת בקונסול.

הזרימה המלאה:

```
WhatsApp → Kapso (webhook) → Vercel function → Gemini (חושב + tools) → Maton (יומן/זום/Gmail) → תשובה בעברית
```

- **Kapso** — מקבל ושולח הודעות WhatsApp Business
- **Gemini Flash Lite 3.1** — חשיבה + function calling
- **Maton** — אינטגרציות (Google Calendar, Zoom, Gmail וכל השאר)
- פריסה ל-**Vercel** + הגדרת webhooks + סנכרון ENV — אוטומטי

## התקנה בקליק אחד

```bash
npx skills add amichaiai/whatsapp-agent-skill
```

זה מתקין את הסקיל לסוכן ה-AI שלך (Claude Code, Cursor, Windsurf ועוד). אחרי ההתקנה פשוט בקש מהסוכן: **"בנה לי בוט וואטסאפ"** — והוא יבנה, יפרוס ויחבר הכל עם המפתחות שלך.

## מה צריך מראש

3 מפתחות API (כל משתתף מכניס את שלו):

| משתנה | מה זה | איפה משיגים |
|---|---|---|
| `KAPSO_API_KEY` | מפתח Kapso | Kapso dashboard → Project Settings → API Keys |
| `GEMINI_API_KEY` | מפתח Gemini | https://aistudio.google.com/apikey |
| `MATON_API_KEY` | מפתח Maton | https://maton.ai → Settings |

בנוסף: Vercel CLI מחובר (`npx vercel login`).

## מה הסקיל עושה

1. יוצר פרויקט Next.js מהתבניות שב-`templates/`
2. שואב את ה-IDs ההכרחיים מ-Kapso ו-Maton דרך ה-API
3. דוחף ENV ל-Vercel ופורס לפרודקשן
4. יוצר webhook ב-Kapso שמצביע על הפרודקשן
5. מאמת end-to-end עם `/api/test`

## מבנה הרֵפו

- `SKILL.md` — ההוראות שהסוכן קורא ומריץ
- `references/` — מדריכי API מפורטים (Kapso, Maton, Gemini)
- `templates/` — קוד מקור מלא של הסוכן (Next.js)

---

נבנה ע"י [AI Master](https://ai-masterclub.com) · עמיחי שקל
