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
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImageResponse } from '@vercel/og';
import { OG_HEIGHT, OG_WIDTH, cardView } from '../../src/share/card.js';
import { OgCard } from '../../src/share/OgCard.js';
import { CACHE_HIT, CACHE_MISS, idFrom, loadShareCard, originOf } from '../_lib/data.js';
import { ogAssets } from '../_lib/og.js';

// Vercel runs this on Node and compiles it to CommonJS (no import.meta.url there), hence both.
const here = typeof __dirname === 'string' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
const { fonts: loadFonts, photo } = ogAssets(here);

async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const id = idFrom(request);
  const { card, error } = id ? await loadShareCard(id) : { card: null };
  if (error) console.error(`og image ${id}: ${error}`);
  if (!card) {
    return new Response(null, { status: 307, headers: { Location: `${origin}/og/roar-share.jpg`, 'Cache-Control': CACHE_MISS } });
  }
  const [fonts, photoSrc] = await Promise.all([loadFonts(), photo(origin, card.who.slug)]);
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
