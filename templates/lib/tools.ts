import type { Role } from './role';
import {
  isWithinWorkingHours,
  localDayOfWeek,
  parseWorkingDays,
  parseWorkingHours,
  nowDescription,
  TZ
} from './time';
import { createEvent, deleteEvent, listEvents, updateEvent } from './maton';
import {
  createMeeting as zoomCreate,
  deleteMeeting as zoomDelete,
  getMeeting as zoomGet,
  listMeetings as zoomList,
  updateMeeting as zoomUpdate
} from './zoom';

// Gemini function declarations use a JSON-schema-like format with uppercase types.
// See: https://ai.google.dev/gemini-api/docs/function-calling

const ownerFunctionDeclarations = [
  {
    name: 'get_current_time',
    description: 'Returns the current date and time in Asia/Jerusalem timezone. Always call this before computing relative dates like "tomorrow" or "next Tuesday".',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'list_calendar_events',
    description: 'Returns events from the calendar between time_min and time_max (ISO 8601).',
    parameters: {
      type: 'OBJECT',
      properties: {
        time_min: { type: 'STRING', description: 'ISO 8601 start of range, e.g. 2026-05-04T00:00:00+03:00' },
        time_max: { type: 'STRING', description: 'ISO 8601 end of range' }
      },
      required: ['time_min', 'time_max']
    }
  },
  {
    name: 'create_calendar_event',
    description:
      'Creates a calendar event. ⚠️ USE ONLY FOR IN-PERSON / PHYSICAL meetings (קפה, משרד, פיזית). ' +
      'NEVER use this for Zoom / video / online / digital meetings — for those use create_zoom_and_calendar_event.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Event title in Hebrew' },
        start: { type: 'STRING', description: 'ISO 8601 start, e.g. 2026-05-05T15:00:00+03:00' },
        end: { type: 'STRING', description: 'ISO 8601 end' },
        description: { type: 'STRING', description: 'Optional details' },
        attendee_emails: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Optional list of attendee emails'
        }
      },
      required: ['title', 'start', 'end']
    }
  },
  {
    name: 'update_calendar_event',
    description: 'Updates fields of an existing event by id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        event_id: { type: 'STRING' },
        title: { type: 'STRING' },
        start: { type: 'STRING' },
        end: { type: 'STRING' },
        description: { type: 'STRING' }
      },
      required: ['event_id']
    }
  },
  {
    name: 'delete_calendar_event',
    description: 'Deletes an event by id.',
    parameters: {
      type: 'OBJECT',
      properties: { event_id: { type: 'STRING' } },
      required: ['event_id']
    }
  },
  {
    name: 'find_free_slots',
    description: 'Finds free time slots within a date range, considering working hours.',
    parameters: {
      type: 'OBJECT',
      properties: {
        time_min: { type: 'STRING', description: 'ISO 8601 start of search range' },
        time_max: { type: 'STRING', description: 'ISO 8601 end of search range' },
        duration_minutes: { type: 'NUMBER', description: 'Slot duration in minutes' }
      },
      required: ['time_min', 'time_max', 'duration_minutes']
    }
  },
  // ===== Zoom tools =====
  {
    name: 'list_zoom_meetings',
    description: 'List Amichai\'s Zoom meetings. Filter by type: upcoming (default), scheduled, previous_meetings, or live.',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', description: 'upcoming | scheduled | previous_meetings | live' },
        limit: { type: 'NUMBER', description: 'Max results (default 10, max 30)' }
      }
    }
  },
  {
    name: 'get_zoom_meeting',
    description: 'Get full details of a specific Zoom meeting by its numeric id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        meeting_id: { type: 'STRING', description: 'Numeric Zoom meeting id' }
      },
      required: ['meeting_id']
    }
  },
  {
    name: 'create_zoom_meeting',
    description: 'Create a Zoom meeting on Amichai\'s account. Returns the join_url and meeting id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: { type: 'STRING', description: 'Meeting topic in Hebrew' },
        start_time: { type: 'STRING', description: 'ISO 8601 start with TZ offset, e.g. 2026-05-05T15:00:00+03:00' },
        duration_minutes: { type: 'NUMBER', description: 'Duration in minutes' },
        agenda: { type: 'STRING', description: 'Optional agenda/notes' },
        waiting_room: { type: 'BOOLEAN', description: 'Default true' }
      },
      required: ['topic', 'start_time', 'duration_minutes']
    }
  },
  {
    name: 'update_zoom_meeting',
    description: 'Update an existing Zoom meeting (topic, time, duration, agenda).',
    parameters: {
      type: 'OBJECT',
      properties: {
        meeting_id: { type: 'STRING' },
        topic: { type: 'STRING' },
        start_time: { type: 'STRING', description: 'ISO 8601 with TZ offset' },
        duration_minutes: { type: 'NUMBER' },
        agenda: { type: 'STRING' }
      },
      required: ['meeting_id']
    }
  },
  {
    name: 'delete_zoom_meeting',
    description: 'Delete (cancel) a Zoom meeting by id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        meeting_id: { type: 'STRING' },
        notify: { type: 'BOOLEAN', description: 'Notify registrants/attendees' }
      },
      required: ['meeting_id']
    }
  },
  // ===== Composite: Zoom + Calendar in one shot =====
  {
    name: 'create_zoom_and_calendar_event',
    description:
      '⭐ DEFAULT TOOL FOR ANY ZOOM/VIDEO/ONLINE MEETING. ' +
      'Creates both a Zoom meeting AND a Google Calendar event with the Zoom join link inside the event description. ' +
      'Use this whenever the user mentions: zoom / זום / וידאו / video / online / אונליין / דיגיטלי / call / שיחת וידאו. ' +
      'Always prefer this over create_calendar_event whenever the meeting type is online/zoom.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Title for both Zoom topic and calendar event' },
        start: { type: 'STRING', description: 'ISO 8601 start with TZ offset' },
        end: { type: 'STRING', description: 'ISO 8601 end' },
        description: { type: 'STRING', description: 'Optional notes for the calendar event' },
        attendee_emails: { type: 'ARRAY', items: { type: 'STRING' } }
      },
      required: ['title', 'start', 'end']
    }
  }
] as const;

const guestFunctionDeclarations = [
  {
    name: 'get_current_time',
    description: 'Returns the current date and time in Asia/Jerusalem timezone.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'find_free_slots_for_meeting',
    description: 'Finds available meeting slots with Amichai. Restricted to working hours and days. Returns up to 3 suggestions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        duration_minutes: { type: 'NUMBER', description: 'Duration up to 60 minutes' },
        time_min: { type: 'STRING', description: 'Earliest acceptable ISO 8601 datetime' },
        time_max: { type: 'STRING', description: 'Latest acceptable ISO 8601 datetime' }
      },
      required: ['duration_minutes', 'time_min', 'time_max']
    }
  },
  {
    name: 'book_meeting',
    description: 'Books a meeting with Amichai. The slot must be within working hours, duration <=60 minutes, and the guest must not have booked more than the weekly limit.',
    parameters: {
      type: 'OBJECT',
      properties: {
        start: { type: 'STRING', description: 'ISO 8601 start, e.g. 2026-05-05T15:00:00+03:00' },
        duration_minutes: { type: 'NUMBER', description: 'Duration in minutes (max 60)' },
        guest_name: { type: 'STRING', description: 'Full name of the guest' },
        topic: { type: 'STRING', description: 'Topic / purpose of the meeting in Hebrew' },
        guest_email: { type: 'STRING', description: 'Optional email for sending calendar invite' }
      },
      required: ['start', 'duration_minutes', 'guest_name', 'topic']
    }
  }
] as const;

export function declarationsFor(_role: Role) {
  // Everyone gets the full toolset now.
  return ownerFunctionDeclarations;
}

// --- Executors ---

type ToolArgs = Record<string, unknown>;
type ToolResult = Record<string, unknown>;

const guestBookings = new Map<string, number[]>(); // phone -> timestamps of bookings

function trackGuestBooking(phone: string): boolean {
  const limit = Number(process.env.GUEST_MAX_MEETINGS_PER_WEEK ?? 2);
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const recent = (guestBookings.get(phone) ?? []).filter((t) => t > now - weekMs);
  if (recent.length >= limit) return false;
  recent.push(now);
  guestBookings.set(phone, recent);
  return true;
}

function clampDuration(min: number, max = 60): number {
  return Math.max(15, Math.min(max, Math.round(min)));
}

function generateSlots(
  rangeStart: Date,
  rangeEnd: Date,
  durationMin: number,
  busy: { start: Date; end: Date }[]
): Date[] {
  const stepMin = 30;
  const slots: Date[] = [];
  const cursor = new Date(rangeStart);
  while (cursor < rangeEnd) {
    const end = new Date(cursor.getTime() + durationMin * 60_000);
    if (end > rangeEnd) break;
    if (isWithinWorkingHours(cursor) && isWithinWorkingHours(new Date(end.getTime() - 1))) {
      const overlap = busy.some((b) => cursor < b.end && end > b.start);
      if (!overlap) slots.push(new Date(cursor));
    }
    cursor.setMinutes(cursor.getMinutes() + stepMin);
  }
  return slots;
}

async function getBusy(timeMin: string, timeMax: string): Promise<{ start: Date; end: Date }[]> {
  const events = await listEvents({ timeMin, timeMax });
  return events
    .map((e) => {
      const start = (e.start as { dateTime?: string })?.dateTime;
      const end = (e.end as { dateTime?: string })?.dateTime;
      if (!start || !end) return null;
      return { start: new Date(start), end: new Date(end) };
    })
    .filter((x): x is { start: Date; end: Date } => x !== null);
}

export async function executeTool(
  name: string,
  args: ToolArgs,
  ctx: { role: Role; phone: string }
): Promise<ToolResult> {
  if (name === 'get_current_time') {
    return { now_iso: new Date().toISOString(), now_local: nowDescription(), timezone: TZ };
  }

  // Full toolset (single role)
  {
    if (name === 'list_calendar_events') {
      const events = await listEvents({
        timeMin: String(args.time_min),
        timeMax: String(args.time_max)
      });
      return {
        events: events.map((e) => ({
          id: e.id,
          title: e.summary,
          start: (e.start as { dateTime?: string })?.dateTime,
          end: (e.end as { dateTime?: string })?.dateTime,
          attendees: e.attendees?.map((a) => a.email)
        }))
      };
    }
    if (name === 'create_calendar_event') {
      const event = await createEvent({
        summary: String(args.title),
        start: String(args.start),
        end: String(args.end),
        description: args.description ? String(args.description) : undefined,
        attendees: Array.isArray(args.attendee_emails)
          ? (args.attendee_emails as string[]).map((email) => ({ email }))
          : undefined
      });
      return { id: event.id, link: event.htmlLink };
    }
    if (name === 'update_calendar_event') {
      const event = await updateEvent({
        eventId: String(args.event_id),
        summary: args.title ? String(args.title) : undefined,
        start: args.start ? String(args.start) : undefined,
        end: args.end ? String(args.end) : undefined,
        description: args.description ? String(args.description) : undefined
      });
      return { id: event.id, link: event.htmlLink };
    }
    if (name === 'delete_calendar_event') {
      await deleteEvent({ eventId: String(args.event_id) });
      return { ok: true };
    }
    if (name === 'find_free_slots') {
      const timeMin = String(args.time_min);
      const timeMax = String(args.time_max);
      const duration = clampDuration(Number(args.duration_minutes), 240);
      const busy = await getBusy(timeMin, timeMax);
      const slots = generateSlots(new Date(timeMin), new Date(timeMax), duration, busy);
      return { slots: slots.slice(0, 10).map((s) => s.toISOString()) };
    }

    // ===== Zoom =====
    if (name === 'list_zoom_meetings') {
      const meetings = await zoomList({
        type: (args.type as 'upcoming' | 'scheduled' | 'previous_meetings' | 'live') ?? 'upcoming',
        page_size: Math.min(Number(args.limit ?? 10), 30)
      });
      return {
        meetings: meetings.map((m) => ({
          id: m.id,
          topic: m.topic,
          start_time: m.start_time,
          duration: m.duration,
          join_url: m.join_url
        }))
      };
    }
    if (name === 'get_zoom_meeting') {
      const m = await zoomGet(String(args.meeting_id));
      return {
        id: m.id,
        topic: m.topic,
        start_time: m.start_time,
        duration: m.duration,
        join_url: m.join_url,
        password: m.password,
        agenda: m.agenda
      };
    }
    if (name === 'create_zoom_meeting') {
      const m = await zoomCreate({
        topic: String(args.topic),
        start_time: String(args.start_time),
        duration: clampDuration(Number(args.duration_minutes), 240),
        agenda: args.agenda ? String(args.agenda) : undefined,
        waiting_room: args.waiting_room === undefined ? undefined : Boolean(args.waiting_room)
      });
      return { id: m.id, topic: m.topic, join_url: m.join_url, password: m.password };
    }
    if (name === 'update_zoom_meeting') {
      await zoomUpdate({
        id: String(args.meeting_id),
        topic: args.topic ? String(args.topic) : undefined,
        start_time: args.start_time ? String(args.start_time) : undefined,
        duration: args.duration_minutes ? clampDuration(Number(args.duration_minutes), 240) : undefined,
        agenda: args.agenda ? String(args.agenda) : undefined
      });
      return { ok: true };
    }
    if (name === 'delete_zoom_meeting') {
      await zoomDelete({
        id: String(args.meeting_id),
        notify: Boolean(args.notify)
      });
      return { ok: true };
    }

    // ===== Composite: Zoom + Calendar =====
    if (name === 'create_zoom_and_calendar_event') {
      const title = String(args.title);
      const start = String(args.start);
      const end = String(args.end);
      const startMs = new Date(start).getTime();
      const endMs = new Date(end).getTime();
      const duration = Math.max(15, Math.round((endMs - startMs) / 60_000));

      const zoom = await zoomCreate({
        topic: title,
        start_time: start,
        duration,
        agenda: args.description ? String(args.description) : undefined
      });

      const description = [
        args.description ? String(args.description) : null,
        '',
        '🔗 Zoom:',
        zoom.join_url,
        zoom.password ? `סיסמה: ${zoom.password}` : null,
        `Meeting ID: ${zoom.id}`
      ]
        .filter(Boolean)
        .join('\n');

      const event = await createEvent({
        summary: title,
        start,
        end,
        description,
        attendees: Array.isArray(args.attendee_emails)
          ? (args.attendee_emails as string[]).map((email) => ({ email }))
          : undefined
      });

      return {
        zoom_id: zoom.id,
        join_url: zoom.join_url,
        password: zoom.password,
        calendar_event_id: event.id,
        calendar_link: event.htmlLink,
        start,
        end
      };
    }
  }


  return { error: 'unknown_tool', name };
}
