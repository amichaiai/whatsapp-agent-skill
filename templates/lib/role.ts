// Single-role mode: everyone gets the same treatment.
// (kept the file so existing imports keep working)
export type Role = 'user';

export function identify(_phone: string): Role {
  return 'user';
}
