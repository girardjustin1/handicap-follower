/**
 * GET /s/idea/<id> (rewritten here by vercel.json as /api/share/idea?id=<id>).
 *
 * A small HTML page: per-bet Open Graph / Twitter tags for link previews, and an instant
 * redirect to /#/idea/<id> for people. Unknown, unconfirmed or rejected ids get the generic
 * ROAR tags and a redirect home.
 */
import { OG_HEIGHT, OG_WIDTH, appIdeaPath, imageAlt, ogIdeaPath, shareDescription, shareIdeaUrl, shareTitle } from '../../src/share/card.js';
import { genericMeta, sharePageHtml } from '../../src/share/page.js';
import { CACHE_HIT, CACHE_MISS, idFrom, loadShareCard, originOf } from '../_lib/data.js';

async function handler(request: Request): Promise<Response> {
  const origin = originOf(request);
  const id = idFrom(request);
  const { card, error } = id ? await loadShareCard(id) : { card: null };
  if (error) console.error(`share page ${id}: ${error}`);

  const pageUrl = id ? shareIdeaUrl(origin, id) : `${origin}/`;
  const meta = card
    ? {
        title: shareTitle(card),
        description: shareDescription(card),
        pageUrl,
        // ?r= changes when the bet is graded, so crawlers that cache by URL fetch the new chip.
        imageUrl: `${origin}${ogIdeaPath(card.id)}?r=${card.result}`,
        imageAlt: imageAlt(card),
        imageWidth: OG_WIDTH,
        imageHeight: OG_HEIGHT,
        redirectTo: appIdeaPath(card.id),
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
