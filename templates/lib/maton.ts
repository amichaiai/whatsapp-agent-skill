import { TZ } from './time';

const BASE = 'https://gateway.maton.ai/google-calendar';

type EventDateTime = { dateTime: string; timeZone?: string };

export type CalendarEvent = {
  id: string;
  summary?: string;
  description?: string;
  start?: EventDateTime | { date: string };
  end?: EventDateTime | { date: string };
  attendees?: { email: string; displayName?: string; responseStatus?: string }[];
  htmlLink?: string;
};

async function matonRequest<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  const key = process.env.MATON_API_KEY;
  if (!key) throw new Error('MATON_API_KEY is not set');

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Maton ${method} ${path} failed: ${res.status} ${text}`);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function listEvents(args: {
  timeMin: string;
  timeMax: string;
  calendarId?: string;
  maxResults?: number;
}): Promise<CalendarEvent[]> {
  const calendarId = args.calendarId ?? 'primary';
  const params = new URLSearchParams({
    timeMin: args.timeMin,
    timeMax: args.timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(args.maxResults ?? 50)
  });
  const data = await matonRequest<{ items: CalendarEvent[] }>(
    'GET',
    `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`
  );
  return data.items ?? [];
}

export async function createEvent(args: {
  summary: string;
  start: string; // ISO 8601
  end: string;
  description?: string;
  attendees?: { email: string; displayName?: string }[];
  calendarId?: string;
  sendUpdates?: 'all' | 'externalOnly' | 'none';
}): Promise<CalendarEvent> {
  const calendarId = args.calendarId ?? 'primary';
  const sendUpdates = args.sendUpdates ?? 'all';
  const body = {
    summary: args.summary,
    description: args.description,
    start: { dateTime: args.start, timeZone: TZ },
    end: { dateTime: args.end, timeZone: TZ },
    attendees: args.attendees
  };
  return matonRequest<CalendarEvent>(
    'POST',
    `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=${sendUpdates}`,
    body
  );
}

export async function updateEvent(args: {
  eventId: string;
  summary?: string;
  start?: string;
  end?: string;
  description?: string;
  calendarId?: string;
}): Promise<CalendarEvent> {
  const calendarId = args.calendarId ?? 'primary';
  const body: Record<string, unknown> = {};
  if (args.summary !== undefined) body.summary = args.summary;
  if (args.description !== undefined) body.description = args.description;
  if (args.start) body.start = { dateTime: args.start, timeZone: TZ };
  if (args.end) body.end = { dateTime: args.end, timeZone: TZ };
  return matonRequest<CalendarEvent>(
    'PATCH',
    `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(args.eventId)}`,
    body
  );
}

export async function deleteEvent(args: {
  eventId: string;
  calendarId?: string;
}): Promise<void> {
  const calendarId = args.calendarId ?? 'primary';
  await matonRequest<void>(
    'DELETE',
    `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(args.eventId)}`
  );
}
