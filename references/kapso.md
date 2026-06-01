# Kapso API Reference (for WhatsApp Agent Skill)

**Hosts:**
- Platform-management: `https://api.kapso.ai/api/v1` (whatsapp_configs, agents, projects)
- Platform v1 (newer): `https://api.kapso.ai/platform/v1` (webhooks, webhook_deliveries, contacts)
- Meta-proxy (sending): `https://api.kapso.ai/meta/whatsapp/v24.0/{phone_number_id}` (messages, templates)

**Auth header (all):**
```
X-API-Key: <KAPSO_API_KEY>
```
(Bearer also accepted; X-API-Key is canonical.)

---

## 1. Discover Phone Number ID

```bash
curl -H "X-API-Key: $KAPSO_API_KEY" \
  "https://api.kapso.ai/api/v1/whatsapp_configs"
```

Response shape:
```json
{
  "data": [{
    "id": "<internal-uuid>",
    "phone_number_id": "1038770665994329",
    "business_account_id": "835781966238120",
    "display_phone_number": "+1 201-510-5343",
    "display_phone_number_normalized": "12015105343",
    "status": "CONNECTED",
    "kind": "production"
  }]
}
```

Use `phone_number_id` for sending messages and webhook scoping.

---

## 2. Send Text Message

```bash
curl -X POST -H "X-API-Key: $KAPSO_API_KEY" -H "Content-Type: application/json" \
  "https://api.kapso.ai/meta/whatsapp/v24.0/$PHONE_ID/messages" \
  -d '{
    "messaging_product": "whatsapp",
    "recipient_type": "individual",
    "to": "+972541234567",
    "type": "text",
    "text": {"body": "היי 👋"}
  }'
```

Returns `{ messages: [{id: "wamid.xxx"}] }`.

---

## 3. Send Template (outside 24h window)

```bash
curl -X POST -H "X-API-Key: $KAPSO_API_KEY" -H "Content-Type: application/json" \
  "https://api.kapso.ai/meta/whatsapp/v24.0/$PHONE_ID/messages" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "+972541234567",
    "type": "template",
    "template": {
      "name": "hello_personal",
      "language": {"code": "he"},
      "components": [{
        "type": "body",
        "parameters": [{"type": "text", "text": "דני"}]
      }]
    }
  }'
```

Outside the 24-hour customer service window, **only approved templates work**.

---

## 4. Create Template (must wait for Meta approval)

```bash
curl -X POST -H "X-API-Key: $KAPSO_API_KEY" -H "Content-Type: application/json" \
  "https://api.kapso.ai/meta/whatsapp/v24.0/$BUSINESS_ACCOUNT_ID/message_templates" \
  -d '{
    "name": "hello_personal",
    "language": "he",
    "category": "MARKETING",
    "components": [{
      "type": "BODY",
      "text": "היי {{1}} 👋 כאן עמיחי.",
      "example": {"body_text": [["דני"]]}
    }]
  }'
```

Returns `{id, status: "PENDING"}`. Approval typically within 15 min – 24 h.

**Categories:**
- `UTILITY` — transactional, faster approval
- `MARKETING` — promotional/outreach
- `AUTHENTICATION` — OTPs

**Naming:** lowercase, snake_case, no spaces.

---

## 5. Create Webhook (Kapso v2)

```bash
curl -X POST -H "X-API-Key: $KAPSO_API_KEY" -H "Content-Type: application/json" \
  "https://api.kapso.ai/platform/v1/whatsapp/webhooks" \
  -d '{
    "whatsapp_webhook": {
      "url": "https://<your-domain>/api/whatsapp/webhook",
      "phone_number_id": "1038770665994329",
      "secret_key": "wh_sec_<random-48-hex>",
      "webhook_type": "kapso",
      "events": ["whatsapp.message.received"]
    }
  }'
```

Returns the saved webhook with `id`. The `secret_key` you sent is what you'll use for HMAC verification — Kapso doesn't generate one, you provide it.

**Update URL** (PUT, not PATCH — PATCH returns null fields):
```bash
curl -X PUT -H "X-API-Key: $KAPSO_API_KEY" -H "Content-Type: application/json" \
  "https://api.kapso.ai/platform/v1/whatsapp/webhooks/$WEBHOOK_ID" \
  -d '{"whatsapp_webhook": {"url": "https://new-url/..."}}'
```

**Events to subscribe:**
- `whatsapp.message.received` — main one
- `whatsapp.message.sent`, `whatsapp.message.delivered`, `whatsapp.message.read`, `whatsapp.message.failed`

---

## 6. Webhook Payload (v2 — Kapso style)

⚠️ **Different from raw Meta payload!** Kapso v2 has a **single** `message` object, not an array.

```json
{
  "message": {
    "from": "972512491997",
    "id": "wamid.xxx",
    "timestamp": "1777903541",
    "type": "text",
    "text": {"body": "היי"},
    "kapso": {
      "direction": "inbound",
      "status": "delivered",
      "processing_status": "pending",
      "has_media": false,
      "origin": "cloud_api",
      "content": "היי"
    }
  },
  "conversation": {
    "id": "<uuid>",
    "business_scoped_user_id": "IL.xxx",
    "contact_name": "Gal Havkin",
    "phone_number_id": "1038770665994329"
  },
  "is_new_conversation": false,
  "phone_number_id": "1038770665994329"
}
```

Notice: `from` is **without `+`** prefix (E.164 with no plus). When sending replies, prepend `+`.

**Parser snippet** (Node.js):
```typescript
function extractTextMessages(payload: any) {
  if (payload?.message?.type === 'text' && payload.message.text?.body) {
    const from = payload.message.from.startsWith('+')
      ? payload.message.from
      : `+${payload.message.from}`;
    return [{ ...payload.message, from }];
  }
  // Fallback to Meta-style array
  if (Array.isArray(payload?.messages)) {
    return payload.messages.filter((m: any) =>
      m.type === 'text' && m.text?.body
    );
  }
  return [];
}
```

---

## 7. Webhook Signature Verification (HMAC-SHA256)

Header: `x-webhook-signature: <hex digest>` (sometimes prefixed `sha256=`).

```typescript
import crypto from 'crypto';

function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.KAPSO_WEBHOOK_SECRET!;
  if (!header) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = header.replace(/^sha256=/, '');
  const a = Buffer.from(provided, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

**Important:** Verify against the **raw request body** (not parsed JSON). In Next.js: `await request.text()` first, then `JSON.parse`.

---

## 8. Webhook Deliveries (debugging)

```bash
curl -H "X-API-Key: $KAPSO_API_KEY" \
  "https://api.kapso.ai/platform/v1/webhook_deliveries?per_page=10"
```

Returns list of delivery attempts with `status`, `response_status`, `error_message`, `attempt_count`. Use this to debug "why isn't my webhook firing".

Get single delivery:
```bash
curl -H "X-API-Key: $KAPSO_API_KEY" \
  "https://api.kapso.ai/platform/v1/webhook_deliveries/$DID"
```

---

## 9. Plan Limits (Free tier)

- 2,000 messages / month
- 100,000 function calls / month
- 1 connected phone number
- 1 GB media storage
- Unlimited API calls

---

## 10. Rate Limit (24h window)

WhatsApp business rule: you can only send free-form messages within 24 h of the last user message. After that:
- ❌ Free-form text → fails with code `131047`
- ✅ Approved templates → work always

**Workaround:** Always have at least one approved template (e.g., `hello_personal`) for re-engagement.

---

## Common gotchas

| Symptom | Cause | Fix |
|---|---|---|
| Webhook returns 401 from Vercel | Vercel Deployment Protection on | Disable in Vercel settings |
| `extractTextMessages` returns 0 | Code expects Meta `messages` array but Kapso v2 sends `message` (singular) | Use the parser snippet above |
| Reply never sent | `void processMessage()` fire-and-forget killed by Vercel serverless | Use `await` not `void` |
| 422 on send | Outside 24h window OR malformed body | Use template OR fix body |
| PATCH webhook returns null fields | PATCH bug in Kapso platform API | Use PUT with full body |
