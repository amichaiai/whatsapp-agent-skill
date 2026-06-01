const HOUR_MS = 60 * 60 * 1000;
const buckets = new Map<string, number[]>();

export type RateLimitResult = { allowed: boolean; remaining: number; resetIn: number };

export function check(phone: string): RateLimitResult {
  const limit = Number(process.env.GUEST_RATE_LIMIT_PER_HOUR ?? 20);
  const now = Date.now();
  const windowStart = now - HOUR_MS;
  const previous = buckets.get(phone) ?? [];
  const recent = previous.filter((t) => t > windowStart);

  if (recent.length >= limit) {
    const oldest = recent[0];
    return { allowed: false, remaining: 0, resetIn: HOUR_MS - (now - oldest) };
  }

  recent.push(now);
  buckets.set(phone, recent);
  return { allowed: true, remaining: limit - recent.length, resetIn: HOUR_MS };
}
