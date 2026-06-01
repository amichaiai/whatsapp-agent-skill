# Maton API Reference (for WhatsApp Agent Skill)

Maton is a unified gateway to integrations (Google Calendar, Zoom, Gmail, Slack, etc.). One API key + one OAuth-per-app, then proxy native API calls.

## Hosts

- **Management:** `https://api.maton.ai` — connections lifecycle, user info
- **Gateway:** `https://gateway.maton.ai/{service}/{native-api-path}` — proxied calls

## Auth (both hosts)

```
Authorization: Bearer <MATON_API_KEY>
```

Token format: `v2.<base64-stuff>` — long, ~150 chars.

---

## 1. Discover existing connections

```bash
curl -H "Authorization: Bearer $MATON_API_KEY" \
  "https://api.maton.ai/connections"
```

Response:
```json
{
  "connections": [
    {
      "connection_id": "uuid",
      "status": "ACTIVE",
      "app": "google-calendar",
      "url": "https://connect.maton.ai/?session_token=...",
      "method": "OAUTH2",
      "metadata": {
        "email": "user@gmail.com",
        ...
      }
    }
  ]
}
```

Status values: `ACTIVE` (working), `PENDING` (OAuth not completed), `FAILED`.

---

## 2. Create new connection (OAuth start)

```bash
curl -X POST -H "Authorization: Bearer $MATON_API_KEY" \
  -H "Content-Type: application/json" \
  "https://api.maton.ai/connections" \
  -d '{"app":"zoom"}'
```

Returns `{connection_id: "..."}`. Then fetch the connection details to get the OAuth URL:

```bash
curl -H "Authorization: Bearer $MATON_API_KEY" \
  "https://api.maton.ai/connections/$CONNECTION_ID"
```

Give the user the `url` field — they open it in browser, complete OAuth, status changes to ACTIVE.

**Pro tip:** When requesting a new Zoom connection, you can include broader scopes by passing them in the body:
```json
{"app": "zoom", "scopes": ["meeting:write:meeting", "meeting:read:meeting"]}
```
(Note: Maton may or may not honor explicit scopes — depends on their OAuth app config. The user's interactive consent screen will show what's actually being requested.)

---

## 3. Multi-connection support (critical for Zoom)

When there are 2+ ACTIVE connections for the same app (e.g., one Zoom with read-only, one with write), specify which to use:

```bash
curl -H "Authorization: Bearer $MATON_API_KEY" \
  -H "Maton-Connection: $CONNECTION_ID" \
  "https://gateway.maton.ai/zoom/v2/users/me/meetings"
```

Without the header, Maton picks one (usually the older one) — which may have insufficient scopes. **Always pin to a specific connection** for write operations.

---

## 4. Delete connection

```bash
curl -X DELETE -H "Authorization: Bearer $MATON_API_KEY" \
  "https://api.maton.ai/connections/$CONNECTION_ID"
```

---

## 5. Google Calendar (via gateway)

Base: `https://gateway.maton.ai/google-calendar/calendar/v3`

### List events
```
GET /calendars/primary/events?timeMin=ISO&timeMax=ISO&singleEvents=true&orderBy=startTime
```

### Create event
```
POST /calendars/primary/events?sendUpdates=all
{
  "summary": "פגישה עם דני",
  "description": "...",
  "start": {"dateTime": "2026-05-05T15:00:00", "timeZone": "Asia/Jerusalem"},
  "end": {"dateTime": "2026-05-05T15:30:00", "timeZone": "Asia/Jerusalem"},
  "attendees": [{"email": "dani@example.com"}]
}
```

### Update event (PATCH)
```
PATCH /calendars/primary/events/{eventId}
{ "summary": "...", "start": {...} }
```

### Delete event
```
DELETE /calendars/primary/events/{eventId}
```

---

## 6. Zoom (via gateway)

Base: `https://gateway.maton.ai/zoom/v2`

### Get user info
```
GET /users/me
```

### List meetings
```
GET /users/me/meetings?type=upcoming&page_size=20
```
Types: `upcoming`, `scheduled`, `previous_meetings`, `live`.

### Create meeting (requires write scope!)
```
POST /users/me/meetings
{
  "topic": "פגישה עם דני",
  "type": 2,
  "start_time": "2026-05-05T15:00:00",
  "duration": 30,
  "timezone": "Asia/Jerusalem",
  "settings": {
    "host_video": true,
    "participant_video": true,
    "join_before_host": false,
    "mute_upon_entry": true,
    "waiting_room": true
  }
}
```
`type`: 1 = instant, 2 = scheduled, 3 = recurring no fixed time, 8 = recurring fixed.

### Update meeting
```
PATCH /meetings/{meetingId}
{ "topic": "...", "start_time": "...", "duration": 60, "timezone": "Asia/Jerusalem" }
```

### Delete meeting
```
DELETE /meetings/{meetingId}
```

---

## 7. Gmail (via gateway)

Base: `https://gateway.maton.ai/google-mail/gmail/v1`

### List messages
```
GET /users/me/messages?q=is:unread
```

### Get message
```
GET /users/me/messages/{id}
```

### Send message
```
POST /users/me/messages/send
{ "raw": "<base64url-encoded RFC 2822 message>" }
```

---

## 8. Other supported apps (full list)

```
airtable, apollo, chargebee, google-ads, google-analytics-admin,
google-analytics-data, google-calendar, google-docs, google-drive,
google-forms, google-mail, google-search-console, google-sheets,
hubspot, jira, jotform, notion, quickbooks, salesforce, shopify,
slack, stripe, typeform, xero, zoom
```

Use the same pattern: connect → ACTIVE → call `gateway.maton.ai/<app>/<native-path>` with `Maton-Connection` header.

---

## 9. Common gotchas

| Symptom | Cause | Fix |
|---|---|---|
| Returns HTML (Zoom marketing page) | Wrong path — used `/zoom/users/me` instead of `/zoom/v2/users/me` | Always include API version in path |
| `code: 4711, missing scopes` | OAuth granted only read scopes | Create new connection (POST /connections); user reauthorizes with write scopes |
| Returns 401 / "Invalid access token" | 2 active connections, picked the wrong one | Add `Maton-Connection: <id>` header |
| Connection status PENDING forever | User didn't complete OAuth | Re-fetch connection to get fresh URL, send to user |
| Token expires | Maton refreshes automatically — but if app revokes, you'll see FAILED | Delete + recreate |

---

## 10. Discovery snippet

To enumerate everything available:

```bash
M="$MATON_API_KEY"
echo "=== user ==="; curl -sS -H "Authorization: Bearer $M" https://api.maton.ai/user | jq
echo "=== connections ==="; curl -sS -H "Authorization: Bearer $M" https://api.maton.ai/connections | jq
echo "=== zoom user (if connected) ==="; \
  curl -sS -H "Authorization: Bearer $M" https://gateway.maton.ai/zoom/v2/users/me | jq
echo "=== calendar primary ==="; \
  curl -sS -H "Authorization: Bearer $M" https://gateway.maton.ai/google-calendar/calendar/v3/calendars/primary | jq
```
