/** profiles.handle must match ^[A-Za-z0-9_]{3,30}$ (see the init migration). */
export const HANDLE_RE = /^[A-Za-z0-9_]{3,30}$/;

/** "Jordan.Tester+bets@x.com" → "Jordan_Tester_bets" — always a valid handle. */
export function handleFromEmail(email: string | null | undefined): string {
  const local = (email ?? '').split('@')[0];
  let h = local
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  if (h.length < 3) h = `${h}${h ? '_' : ''}fan`.slice(0, 30);
  return h;
}

/** The handle to try on attempt n (0 = as is): base, base_2, base_3 … then a random suffix, always ≤ 30 chars. */
export function handleCandidate(base: string, attempt: number): string {
  if (attempt === 0) return base;
  const suffix = attempt < 5 ? `_${attempt + 1}` : `_${Math.floor(1000 + Math.random() * 9000)}`;
  return `${base.slice(0, 30 - suffix.length)}${suffix}`;
}
