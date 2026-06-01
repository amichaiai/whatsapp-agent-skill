import { TZ } from './time';

const BASE = 'https://gateway.maton.ai/zoom/v2';

export type ZoomMeeting = {
  id: number;
  topic: string;
  agenda?: string;
  start_time: string; // ISO 8601, UTC
  duration: number;   // minutes
  timezone?: string;
  join_url: string;
  start_url?: string;
  password?: string;
  type: number;
  settings?: Record<string, unknown>;
};

async function zoomRequest<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  const key = process.env.MATON_API_KEY;
  if (!key) throw new Error('MATON_API_KEY is not set');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json'
  };
  // Pin to the Zoom connection that has full write scopes.
  const conn = process.env.MATON_ZOOM_CONNECTION_ID;
  if (conn) headers['Maton-Connection'] = conn;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Zoom ${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function listMeetings(args: {
  type?: 'upcoming' | 'scheduled' | 'previous_meetings' | 'live';
  page_size?: number;
}): Promise<ZoomMeeting[]> {
  const params = new URLSearchParams({
    type: args.type ?? 'upcoming',
    page_size: String(args.page_size ?? 20)
  });
  const data = await zoomRequest<{ meetings: ZoomMeeting[] }>('GET', `/users/me/meetings?${params.toString()}`);
  return data.meetings ?? [];
}

export async function getMeeting(id: number | string): Promise<ZoomMeeting> {
  return zoomRequest<ZoomMeeting>('GET', `/meetings/${id}`);
}

export async function createMeeting(args: {
  topic: string;
  start_time: string; // ISO 8601, with timezone offset
  duration: number;   // minutes
  agenda?: string;
  password?: string;
  waiting_room?: boolean;
  join_before_host?: boolean;
}): Promise<ZoomMeeting> {
  const body = {
    topic: args.topic,
    type: 2, // scheduled
    start_time: args.start_time,
    duration: args.duration,
    timezone: TZ,
    agenda: args.agenda,
    password: args.password,
    settings: {
      host_video: true,
      participant_video: true,
      join_before_host: args.join_before_host ?? false,
      mute_upon_entry: true,
      waiting_room: args.waiting_room ?? true,
      auto_recording: 'none'
    }
  };
  return zoomRequest<ZoomMeeting>('POST', '/users/me/meetings', body);
}

export async function updateMeeting(args: {
  id: number | string;
  topic?: string;
  start_time?: string;
  duration?: number;
  agenda?: string;
}): Promise<void> {
  const body: Record<string, unknown> = {};
  if (args.topic !== undefined) body.topic = args.topic;
  if (args.agenda !== undefined) body.agenda = args.agenda;
  if (args.start_time !== undefined) {
    body.start_time = args.start_time;
    body.timezone = TZ;
  }
  if (args.duration !== undefined) body.duration = args.duration;
  await zoomRequest<void>('PATCH', `/meetings/${args.id}`, body);
}

export async function deleteMeeting(args: {
  id: number | string;
  notify?: boolean;
}): Promise<void> {
  const params = new URLSearchParams();
  if (args.notify) params.set('schedule_for_reminder', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  await zoomRequest<void>('DELETE', `/meetings/${args.id}${qs}`);
}
