/**
 * The PostgREST client every shared module takes (service role): `db(method, 'table?query',
 * body, prefer)`. The Mac passes engine/src/supabase.ts `rest`; an Edge Function passes a
 * fetch to SUPABASE_URL/rest/v1 with its own service key. Pure TypeScript, no Node or Deno APIs.
 */

/** PostgREST with the service role: `rest(method, 'table?query', body, prefer)`. */
export type Db = <T = unknown>(method: string, path: string, body?: unknown, prefer?: string) => Promise<T>;

/** GET every row of a select, 1000 at a time. */
export async function selectAll<T>(db: Db, path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const sep = path.includes('?') ? '&' : '?';
    const page = await db<T[]>('GET', `${path}${sep}limit=1000&offset=${from}`, undefined, '');
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
