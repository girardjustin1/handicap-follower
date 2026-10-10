/**
 * The tiny HTML page behind a share link (/s/idea/<id>). Link-preview crawlers (iMessage,
 * X, Slack, Discord…) ignore `#` routes, so the link has a real path; this page gives them
 * per-bet Open Graph tags, and sends people straight on to the app (meta refresh + JS).
 *
 * Every value is escaped: titles and alt text carry the handicapper's own words, so a bet
 * named `"><script>…` must stay text inside an attribute.
 */
import { TAGLINE } from './card.js';

/** Text → safe inside an HTML attribute or element. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[c]!);
}

/** A string as a JS literal that can't close the <script> it sits in. */
const jsString = (s: string) => JSON.stringify(s).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export interface ShareMeta {
  title: string;
  description: string;
  /** Absolute URLs. */
  pageUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageWidth: number;
  imageHeight: number;
  /** Where people go: same-origin path like /#/idea/<id>. */
  redirectTo: string;
}

/** The generic ROAR preview: unknown, unconfirmed or rejected bets, or when the data can't be read. */
export function genericMeta(origin: string, pageUrl: string): ShareMeta {
  return {
    title: 'ROAR · Follow the call',
    description: `${TAGLINE} Expert picks. Live odds. Community takes.`,
    pageUrl,
    imageUrl: `${origin}/og/roar-share.jpg`,
    imageAlt: 'Tail or fade? Make your call. A Nick Kostos pick, Ravens +3.5, with Tail and Fade buttons.',
    imageWidth: 1200,
    imageHeight: 630,
    redirectTo: '/',
  };
}

/** Only same-origin paths: a share page never sends anyone off-site. */
const safePath = (p: string) => (/^\/(?![/\\])/.test(p) ? p : '/');

export function sharePageHtml(m: ShareMeta): string {
  const e = escapeHtml;
  const to = safePath(m.redirectTo);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(m.title)}</title>
<meta name="description" content="${e(m.description)}">
<meta property="og:site_name" content="ROAR">
<meta property="og:type" content="website">
<meta property="og:title" content="${e(m.title)}">
<meta property="og:description" content="${e(m.description)}">
<meta property="og:url" content="${e(m.pageUrl)}">
<meta property="og:image" content="${e(m.imageUrl)}">
<meta property="og:image:type" content="${m.imageUrl.endsWith('.jpg') ? 'image/jpeg' : 'image/png'}">
<meta property="og:image:width" content="${m.imageWidth}">
<meta property="og:image:height" content="${m.imageHeight}">
<meta property="og:image:alt" content="${e(m.imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${e(m.title)}">
<meta name="twitter:description" content="${e(m.description)}">
<meta name="twitter:image" content="${e(m.imageUrl)}">
<meta name="twitter:image:alt" content="${e(m.imageAlt)}">
<meta name="theme-color" content="#2F4BFF">
<meta http-equiv="refresh" content="0; url=${e(to)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>location.replace(${jsString(to)});</script>
<style>body{margin:0;font:16px/1.4 system-ui,sans-serif;background:#2F4BFF;color:#fff;display:grid;place-items:center;min-height:100vh;text-align:center}a{color:#fff}</style>
</head>
<body>
<p>Opening ROAR… <a href="${e(to)}">Tap here if nothing happens.</a></p>
</body>
</html>
`;
}
