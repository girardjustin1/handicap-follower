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
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImageResponse } from '@vercel/og';
import { OG_HEIGHT, OG_WIDTH, cardView } from '../../src/share/card.js';
import { OG_FONT, OgCard } from '../../src/share/OgCard.js';
import { CACHE_HIT, CACHE_MISS, idFrom, loadShareCard, originOf } from '../_lib/data.js';

// Inter, static weights (latin subset, OFL — see ../_fonts/LICENSE-Inter.txt). vercel.json's
// `includeFiles` ships them (and the capper photos) with this function; fonts are read once per instance.
// Vercel runs this on Node and compiles it to CommonJS (no import.meta.url there), hence both.
const here = typeof __dirname === 'string' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
const font = async (file: string) => {
  const b = await readFile(path.join(here, '../_fonts', file));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
let fontsOnce: ReturnType<typeof loadFonts> | null = null;
function loadFonts() {
  return Promise.all(([500, 600, 700, 800] as const).map(async (weight) => ({ name: OG_FONT, data: await font(`inter-latin-${weight}-normal.woff`), weight, style: 'normal' as const })));
}

/**
 * The handicapper's photo, public/og/cappers/<slug>.jpg (also served at that stable URL), as a
 * data URI. Read from disk first — vercel.json ships the folder with this function, and a
 * protected preview would answer a fetch to itself with its login page. A photo added after
 * this deploy is fetched by URL (with Vercel's automation-bypass header, when there is one).
 * No photo → initials on the handicapper's colour.
 */
async function photo(origin: string, slug: string): Promise<string | undefined> {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  try {
    return `data:image/jpeg;base64,${(await readFile(path.join(here, '../../public/og/cappers', `${slug}.jpg`))).toString('base64')}`;
  } catch {
    // Not in this deploy's files: try the site.
  }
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
    return `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch (e) {
    console.warn(`og photo ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const id = idFrom(request);
  const { card, error } = id ? await loadShareCard(id) : { card: null };
  if (error) console.error(`og image ${id}: ${error}`);
  if (!card) {
    return new Response(null, { status: 307, headers: { Location: `${origin}/og/roar-share.jpg`, 'Cache-Control': CACHE_MISS } });
  }
  const [fonts, photoSrc] = await Promise.all([(fontsOnce ??= loadFonts()), photo(origin, card.who.slug)]);
  return new ImageResponse(OgCard({ view: cardView(card), photoSrc }), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
    // Lower-case key: it replaces @vercel/og's default (immutable, a year) rather than adding a second header.
    headers: { 'cache-control': CACHE_HIT, 'x-content-type-options': 'nosniff' },
  });
}

/** A Node.js Vercel Function with the web-standard fetch handler. */
export default { fetch: handler };
