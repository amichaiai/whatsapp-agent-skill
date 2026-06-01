export const TZ = process.env.TIMEZONE ?? 'Asia/Jerusalem';

export function nowIso(): string {
  return new Date().toISOString();
}

export function nowDescription(): string {
  const fmt = new Intl.DateTimeFormat('he-IL', {
    timeZone: TZ,
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
  return fmt.format(new Date());
}

export function parseWorkingHours(): { startMin: number; endMin: number } {
  const raw = process.env.WORKING_HOURS ?? '09:00-18:00';
  const [s, e] = raw.split('-');
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  return { startMin: toMin(s), endMin: toMin(e) };
}

export function parseWorkingDays(): Set<number> {
  const raw = process.env.WORKING_DAYS ?? '0,1,2,3,4';
  return new Set(raw.split(',').map((s) => Number(s.trim())));
}

// Returns the day-of-week index in Asia/Jerusalem, where Sunday=0.
export function localDayOfWeek(date: Date): number {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
  const day = fmt.format(date);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[day] ?? 0;
}

export function localMinutesOfDay(date: Date): number {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const [h, m] = fmt.format(date).split(':').map(Number);
  return h * 60 + m;
}

export function isWithinWorkingHours(date: Date): boolean {
  const days = parseWorkingDays();
  if (!days.has(localDayOfWeek(date))) return false;
  const { startMin, endMin } = parseWorkingHours();
  const mins = localMinutesOfDay(date);
  return mins >= startMin && mins < endMin;
}
