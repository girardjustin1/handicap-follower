/**
 * PostgREST with the secret key, for the engine scripts that read and fix rows
 * (`rematch.ts`, `grade.ts`). Only ever talks to the Handicap Follower project.
 * Errors carry the method, table and status — never the key.
 */
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // Keys may come from the environment instead.
}

const PROJECT = 'onrsnvfdrmdabdfpbmfv';

function config() {
  // Accept either the base URL or one ending in /rest/v1 (as copied from the dashboard).
  const url = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  if (new URL(url).hostname !== `${PROJECT}.supabase.co`) throw new Error(`SUPABASE_URL is not project ${PROJECT}`);
  return { url, key };
}

export async function rest<T = unknown>(method: string, path: string, body?: unknown, prefer = 'return=minimal'): Promise<T> {
  const { url, key } = config();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** GET every row of a select, 1000 at a time. */
export async function selectAll<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const sep = path.includes('?') ? '&' : '?';
    const page = await rest<T[]>('GET', `${path}${sep}limit=1000&offset=${from}`, undefined, '');
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
