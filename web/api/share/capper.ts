/**
 * GET /s/capper/<slug> (rewritten here by vercel.json as /api/share/capper?slug=<slug>).
 *
 * A small HTML page: the profile's Open Graph / Twitter tags for link previews, and an
 * instant redirect to /#/capper/<slug> for people. An unknown slug gets the generic ROAR
 * tags and a redirect home.
 */
import { OG_HEIGHT, OG_WIDTH } from '../../src/share/card.js';
import { appCapperPath, capperCardView, capperImageAlt, capperShareDescription, capperShareTitle, ogCapperPath, shareCapperUrl } from '../../src/share/capper.js';
import { genericMeta, sharePageHtml } from '../../src/share/page.js';
import { CACHE_HIT, CACHE_MISS, loadCapperCard, originOf, slugFrom } from '../_lib/data.js';

async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const slug = slugFrom(request);
  const { card, error } = slug ? await loadCapperCard(slug) : { card: null };
  if (error) console.error(`share page capper ${slug}: ${error}`);

  const pageUrl = slug ? shareCapperUrl(origin, slug) : `${origin}/`;
  const meta = card
    ? {
        title: capperShareTitle(card),
        description: capperShareDescription(card),
        pageUrl,
        // ?r= changes with the record, so crawlers that cache by URL fetch the new tiles.
        imageUrl: `${origin}${ogCapperPath(card.slug)}?r=${capperCardView(card).key}`,
        imageAlt: capperImageAlt(card),
        imageWidth: OG_WIDTH,
        imageHeight: OG_HEIGHT,
        redirectTo: appCapperPath(card.slug),
      }
    : genericMeta(origin, pageUrl);

  return new Response(sharePageHtml(meta), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': card ? CACHE_HIT : CACHE_MISS,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

/** A Node.js Vercel Function with the web-standard fetch handler. */
export default { fetch: handler };
