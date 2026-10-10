/**
 * GET /api/og/idea/<id> (rewritten here by vercel.json as /api/og/idea?id=<id>).
 *
 * The 1200×630 PNG a shared bet link previews with: the handicapper's photo, name and
 * @handle, the bet, the game and kickoff (ET), the price, a WON / LOST / PUSH chip once
 * graded, and ROAR's wordmark and tagline. Layout: src/share/OgCard.ts (also in Storybook).
 * Never the tail / fade split — the app hides it until you vote.
 *
 * Unknown, unconfirmed or rejected ids redirect to the generic banner (/og/roar-share.jpg).
 */
import { ImageResponse } from '@vercel/og';
import { OG_HEIGHT, OG_WIDTH, cardView } from '../../src/share/card';
import { OG_FONT, OgCard } from '../../src/share/OgCard';
import { CACHE_HIT, CACHE_MISS, idFrom, loadShareCard, originOf } from '../_lib/data';

export const config = { runtime: 'edge' };

// Inter, static weights (latin subset, OFL — see ../_fonts/LICENSE-Inter.txt), bundled with the function.
const font = (file: string) => fetch(new URL(`../_fonts/${file}`, import.meta.url)).then((r) => r.arrayBuffer());
const FONTS = Promise.all([
  font('inter-latin-500-normal.woff').then((data) => ({ name: OG_FONT, data, weight: 500 as const, style: 'normal' as const })),
  font('inter-latin-600-normal.woff').then((data) => ({ name: OG_FONT, data, weight: 600 as const, style: 'normal' as const })),
  font('inter-latin-700-normal.woff').then((data) => ({ name: OG_FONT, data, weight: 700 as const, style: 'normal' as const })),
  font('inter-latin-800-normal.woff').then((data) => ({ name: OG_FONT, data, weight: 800 as const, style: 'normal' as const })),
]);

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * The handicapper's photo from /og/cappers/<slug>.jpg on this same site, as a data URI.
 * On a protected preview the request carries the automation-bypass header when Vercel
 * provides one. No photo (new capper, or the fetch fails) → initials on their colour.
 */
async function photo(origin: string, slug: string): Promise<string | undefined> {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  try {
    const res = await fetch(`${origin}/og/cappers/${slug}.jpg`, {
      headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
      signal: AbortSignal.timeout(3000),
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) {
      console.warn(`og photo ${slug}: ${res.status} ${type}`);
      return undefined;
    }
    return `data:${type.split(';')[0]};base64,${base64(await res.arrayBuffer())}`;
  } catch (e) {
    console.warn(`og photo ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

export default async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const id = idFrom(request);
  const { card, error } = id ? await loadShareCard(id) : { card: null };
  if (error) console.error(`og image ${id}: ${error}`);
  if (!card) {
    return new Response(null, { status: 307, headers: { Location: `${origin}/og/roar-share.jpg`, 'Cache-Control': CACHE_MISS } });
  }
  const [fonts, photoSrc] = await Promise.all([FONTS, photo(origin, card.who.slug)]);
  return new ImageResponse(OgCard({ view: cardView(card), photoSrc }), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
    // Lower-case key: it replaces @vercel/og's default (immutable, a year) rather than adding a second header.
    headers: { 'cache-control': CACHE_HIT, 'x-content-type-options': 'nosniff' },
  });
}
