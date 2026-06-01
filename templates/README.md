# סוכן WhatsApp · AI Master

בוט מזכיר ב-WhatsApp לעמיחי שקל. שילוב של:
- **Kapso** — ספק WhatsApp Business
- **Gemini Flash Lite 3.1** — מנוע שפה
- **Maton** — חיבור ל-Google Calendar

## איך זה עובד

```
WhatsApp → Kapso → /api/whatsapp/webhook → Gemini (+ tools) → Maton → Google Calendar
                                                                        ↓
                                                        תשובה חוזרת ל-WhatsApp
```

שתי רמות גישה לפי מספר השולח:
- **OWNER** (המספר שלך, ב-`OWNER_PHONE`): גישה מלאה — קריאה, יצירה, עדכון, מחיקה.
- **GUEST** (כל אחד אחר): רק קביעת פגישה חדשה בתוך שעות העבודה, עד 60 דקות, מקסימום 2 פגישות בשבוע.

## ⚠️ לפני deploy — סבב את כל המפתחות

המפתחות שהיו בצ'אט נחשבים compromised. סבב אותם:
1. **Kapso** → Project Settings → API Keys → Regenerate
2. **Gemini** → [AI Studio](https://aistudio.google.com/apikey) → Re-roll
3. **Maton** → Maton dashboard → Reset token

## התקנה מקומית

```bash
npm install
cp .env.example .env.local
# מלא את הערכים ב-.env.local
npm run dev
```

עכשיו השרת על `http://localhost:3000`. כדי שיקבל webhook מ-Kapso צריך tunnel:

```bash
# התקנה חד-פעמית של ngrok או cloudflared
npx ngrok http 3000
# או
cloudflared tunnel --url http://localhost:3000
```

קח את הכתובת הציבורית והכנס אותה ב-Kapso dashboard → Webhooks → URL.

## פריסה ל-Vercel

```bash
npx vercel deploy --prod --yes
```

לאחר ה-deploy:
1. Vercel Dashboard → Project → Settings → Environment Variables → הזן את כל הערכים מ-`.env.example` (production scope).
2. **Re-deploy** (`npx vercel deploy --prod --yes`) — חובה כדי שהמשתנים ייטענו.
3. ב-Kapso dashboard → Webhooks → URL = `https://<vercel-domain>/api/whatsapp/webhook`, סוג: "Kapso Webhooks", שמור את ה-secret והכנס אותו ל-`KAPSO_WEBHOOK_SECRET` ב-Vercel.

## בדיקה (verification)

| בדיקה | מה לעשות | תוצאה צפויה |
|---|---|---|
| Webhook חי | פתח דפדפן ל-`https://<domain>/api/whatsapp/webhook` | `{"ok":true,"service":"whatsapp-agent"}` |
| הודעה מ-OWNER | שלח "מה יש לי ביומן היום?" מהמספר שב-`OWNER_PHONE` | רשימת אירועים מהיומן |
| יצירת אירוע | "קבע לי פגישה מחר ב-15:00 חצי שעה — דמו" | אירוע נוצר ביומן |
| מחיקה | "תבטל את הדמו של מחר" | האירוע נמחק |
| הודעה מ-GUEST | שלח ממספר אחר "אני רוצה לקבוע פגישה ביום ב' אחה"צ" | מקבל 2-3 הצעות חלונות |
| Guest קובע | בחירת חלון | אירוע נוצר עם prefix `[WhatsApp] שם – נושא` |
| Guest מנסה למחוק | "תבטל את הפגישה של דני" ממספר זר | סירוב מנומס |
| Rate limit | 21 הודעות תוך שעה ממספר זר | ההודעה ה-21 חסומה |

לוגים — Vercel Dashboard → Project → Logs.

## Storage

- ברירת מחדל: `STORAGE_DRIVER=local` — Map בזיכרון + מירור ל-`/tmp/chat-history.json`. עובד מצוין לפיתוח, אבל **ב-Vercel serverless ההיסטוריה נמחקת ב-cold start**.
- לפרודקשן רציני: צור [Upstash Redis](https://console.upstash.com/) (free tier מספיק), הזן את הפרטים ב-ENV ושנה ל-`STORAGE_DRIVER=upstash`. אפס שינויים בקוד.

## עלויות צפויות

- **Gemini Flash Lite 3.1**: $0.50/1M input, $3/1M output. תרחיש 100 שיחות יומיות = ~$5/חודש.
- **Kapso**: free tier עד 2,000 הודעות/חודש.
- **Maton**: לפי תוכנית.
- **Vercel**: free tier מספיק להתחלה.
- **Upstash**: free tier מספיק.

## מבנה קוד

```
app/api/whatsapp/webhook/route.ts   ← נקודת כניסה
lib/
  kapso.ts                           ← שליחת WhatsApp + אימות חתימה
  maton.ts                           ← Google Calendar via Maton
  gemini.ts                          ← לולאת שיחה + tool-use
  tools.ts                           ← הצהרת כלים + executor (owner vs guest)
  prompts.ts                         ← system prompts בעברית
  storage.ts / storage-local.ts / storage-upstash.ts
  role.ts                            ← OWNER vs GUEST
  ratelimit.ts                       ← הגנה לאורחים
  time.ts                            ← שעות עבודה + Asia/Jerusalem
```

## שלבים הבאים אחרי שעובד

1. **תוכן לרשתות** — וידאו של שיחה אמיתית → פוסט לינקדין + ריל.
2. **שלב אישור ידני** — לפני שמאשרים פגישה לאורח, שולחים לעמיחי הודעה לאישור.
3. **תזכורות יזומות** — Vercel Cron יום לפני ובוקר של פגישה.
4. **חיבורים נוספים** — Gmail (סיכום אימיילים), Drive, Tasks.
