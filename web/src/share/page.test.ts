import { describe, expect, it } from 'vitest';
import { escapeHtml, genericMeta, sharePageHtml, type ShareMeta } from './page';
import { fromRpc, imageAlt, shareTitle } from './card';

const ID = 'cbbcab2c-8c5e-47b4-b116-6481ca8b00f2';
const meta: ShareMeta = {
  title: 'Cody Brown: Brock Bowers +115 · ROAR',
  description: 'Cody Brown (@CodyBrownBets) · LV @ NE. Tail or fade? Make your call.',
  pageUrl: `https://www.roarbet.app/s/idea/${ID}`,
  imageUrl: `https://www.roarbet.app/api/og/idea/${ID}?r=pending`,
  imageAlt: 'Cody Brown’s pick on ROAR',
  imageWidth: 1200,
  imageHeight: 630,
  redirectTo: `/#/idea/${ID}`,
};

/** Every <meta> tag as [key, content]. */
const tags = (html: string) => [...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].map((m) => [m[1], m[2]] as const);

describe('escapeHtml', () => {
  it('escapes everything that could end an attribute or open a tag', () => {
    expect(escapeHtml(`a&b<c>d"e'f\`g`)).toBe('a&amp;b&lt;c&gt;d&quot;e&#39;f&#96;g');
  });
});

describe('the share page', () => {
  it('carries per-bet Open Graph and Twitter tags', () => {
    const t = Object.fromEntries(tags(sharePageHtml(meta)));
    expect(t['og:title']).toBe('Cody Brown: Brock Bowers +115 · ROAR');
    expect(t['og:image']).toBe(`https://www.roarbet.app/api/og/idea/${ID}?r=pending`);
    expect(t['og:image:width']).toBe('1200');
    expect(t['og:image:height']).toBe('630');
    expect(t['og:image:type']).toBe('image/png');
    expect(t['og:image:alt']).toBe('Cody Brown’s pick on ROAR');
    expect(t['og:url']).toBe(`https://www.roarbet.app/s/idea/${ID}`);
    expect(t['twitter:card']).toBe('summary_large_image');
    expect(t['twitter:image']).toBe(t['og:image']);
  });

  it('sends people on to the app: meta refresh and JS', () => {
    const html = sharePageHtml(meta);
    expect(html).toContain(`<meta http-equiv="refresh" content="0; url=/#/idea/${ID}">`);
    expect(html).toContain(`<script>location.replace("/#/idea/${ID}");</script>`);
  });

  it('a handicapper’s text cannot break out of a tag (HTML injection)', () => {
    const evil = `Over 9.5"><script>alert(1)</script><meta property="og:image" content="https://evil.example/x.png`;
    const card = fromRpc({
      id: ID, attribution: 'own', guest_name: null, bet_type: 'player_prop', teaser_points: null, stated_price: null, result: 'pending', lines: [], guest: null,
      handicapper: { slug: 'codybrown', name: `Cody "<b>"`, handle: 'x', hue: '#000' },
      legs: [{ sport: 'NFL', away: 'A', home: 'B', away_abbr: 'A', home_abbr: 'B', starts_at: '2026-10-11T17:00:00Z', selection: evil, stated_line: null, result: 'pending' }],
    })!;
    const html = sharePageHtml({ ...meta, title: shareTitle(card), imageAlt: imageAlt(card), description: evil });
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<b>');
    expect(html.match(/<script>/g)).toHaveLength(1);
    // Still exactly one og:image, and it's ours.
    expect(tags(html).filter(([k]) => k === 'og:image')).toEqual([['og:image', meta.imageUrl]]);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('never redirects off-site, and the script can’t be closed early', () => {
    for (const to of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
      const html = sharePageHtml({ ...meta, redirectTo: to });
      expect(html).toContain('url=/">');
      expect(html).toContain('location.replace("/")');
    }
    const html = sharePageHtml({ ...meta, redirectTo: '/#/x</script><script>alert(1)//' });
    expect(html).not.toContain('</script><script>alert');
  });

  it('generic tags for an unknown bet: the ROAR banner and home', () => {
    const g = genericMeta('https://www.roarbet.app', 'https://www.roarbet.app/s/idea/x');
    const html = sharePageHtml(g);
    const t = Object.fromEntries(tags(html));
    expect(t['og:title']).toBe('ROAR · Follow the call');
    expect(t['og:image']).toBe('https://www.roarbet.app/og/roar-share.jpg');
    expect(t['og:image:type']).toBe('image/jpeg');
    expect(html).toContain('location.replace("/")');
  });
});
