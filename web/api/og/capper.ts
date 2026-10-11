/**
 * GET /api/og/capper/<slug> (rewritten here by vercel.json as /api/og/capper?slug=<slug>).
 *
 * The 1200×630 PNG a shared profile link previews with: the handicapper's photo, name,
 * @handle and tagline, and three tiles — Record, Win %, Calls. Layout: src/share/CapperOgCard.ts
 * (also in Storybook). An unknown slug redirects to the generic banner (/og/roar-share.jpg).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImageResponse } from '@vercel/og';
import { OG_HEIGHT, OG_WIDTH } from '../../src/share/card.js';
import { capperCardView } from '../../src/share/capper.js';
import { CapperOgCard } from '../../src/share/CapperOgCard.js';
import { CACHE_HIT, CACHE_MISS, loadCapperCard, originOf, slugFrom } from '../_lib/data.js';
import { ogAssets } from '../_lib/og.js';

// Vercel runs this on Node and compiles it to CommonJS (no import.meta.url there), hence both.
const here = typeof __dirname === 'string' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
const { fonts: loadFonts, photo } = ogAssets(here);

async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const slug = slugFrom(request);
  const { card, error } = slug ? await loadCapperCard(slug) : { card: null };
  if (error) console.error(`og image capper ${slug}: ${error}`);
  if (!card) {
    return new Response(null, { status: 307, headers: { Location: `${origin}/og/roar-share.jpg`, 'Cache-Control': CACHE_MISS } });
  }
  const [fonts, photoSrc] = await Promise.all([loadFonts(), photo(origin, card.slug)]);
  return new ImageResponse(CapperOgCard({ view: capperCardView(card), photoSrc }), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
    // Lower-case key: it replaces @vercel/og's default (immutable, a year) rather than adding a second header.
    headers: { 'cache-control': CACHE_HIT, 'x-content-type-options': 'nosniff' },
  });
}

/** A Node.js Vercel Function with the web-standard fetch handler. */
export default { fetch: handler };
