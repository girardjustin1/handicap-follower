/**
 * What the share functions read, as anon: one bet's public fields (`public.share_card`) or one
 * handicapper's (`public.share_capper`).
 *
 * Uses the publishable key the app already ships (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY,
 * set in Vercel for every environment). No service-role key: anon can read no table, only
 * this RPC, and it answers only for a confirmed idea. `_lib` is not a function (leading _).
 * Both functions run on Vercel's Node.js runtime (Fluid compute) with web-standard handlers.
 */
import { fromRpc, isUuid, type ShareCardData } from '../../src/share/card.js';
import { fromCapperRpc, isSlug, type CapperCardData } from '../../src/share/capper.js';

/** CDN cache for a bet: 5 minutes fresh, then served stale while it refreshes. */
export const CACHE_HIT = 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600';
/** Unknown / unconfirmed / failed: a minute, so a bet confirmed just now shows soon. */
export const CACHE_MISS = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

/** The id a rewrite put in `?id=`, if it's a UUID. */
export function idFrom(request: Request): string | null {
  const id = new URL(request.url).searchParams.get('id');
  return isUuid(id) ? id.toLowerCase() : null;
}

/** The site's own origin as the request saw it (www.roarbet.app, or a preview's host). */
export const originOf = (request: Request) => new URL(request.url).origin;

/**
 * The card, or null (unknown, unconfirmed, rejected, or Supabase not configured /
 * not answering — the caller shows the generic preview either way, and logs `error`).
 */
export async function loadShareCard(id: string): Promise<{ card: ShareCardData | null; error?: string }> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { card: null, error: 'Supabase env vars are missing' };
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/share_card`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ p_idea: id }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { card: null, error: `share_card answered ${res.status}` };
    return { card: fromRpc(await res.json()) };
  } catch (e) {
    return { card: null, error: `share_card failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** The slug a rewrite put in `?slug=`, if it looks like one. */
export function slugFrom(request: Request): string | null {
  const slug = new URL(request.url).searchParams.get('slug')?.toLowerCase() ?? null;
  return isSlug(slug) ? slug : null;
}

/** One handicapper's public card from `public.share_capper`, or null (unknown slug, or Supabase not answering). */
export async function loadCapperCard(slug: string): Promise<{ card: CapperCardData | null; error?: string }> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { card: null, error: 'Supabase env vars are missing' };
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/share_capper`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { card: null, error: `share_capper answered ${res.status}` };
    return { card: fromCapperRpc(await res.json()) };
  } catch (e) {
    return { card: null, error: `share_capper failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
