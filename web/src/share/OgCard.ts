/**
 * The 1200×630 link-preview image for a shared bet. One layout, two renderers:
 * the /api/og/idea/<id> function hands it to @vercel/og (Satori → PNG), and Storybook
 * renders it in the browser so the owner can see it.
 *
 * Written with createElement, not JSX, so the Vercel function bundles it without any JSX
 * setup. Satori's rules apply: every box with more than one child is display:flex, styles
 * are inline, images carry width/height. Text is already cut to fit by `cardView`.
 */
import { createElement as h, type ReactElement } from 'react';
import { ROAR_PATHS, ROAR_VIEWBOX, ROAR_ASPECT } from '../assets/brand/roarWordmark.js';
import { OG_HEIGHT, OG_WIDTH, TAGLINE, type CardView, type ShareResult } from './card.js';

export { OG_HEIGHT, OG_WIDTH };

const BLUE = '#2F4BFF';
const BLUE_DEEP = '#1B2FC9';
const INK = '#0E1220';
const MUTED = '#69728A';
const TINT = '#EEF1FF';
const RESULT: Record<ShareResult, string> = { won: '#0E9F6E', lost: '#E0364F', push: '#5B6478', pending: '#B8C0D4' };
const STATUS: Record<'WON' | 'LOST' | 'PUSH', string> = { WON: RESULT.won, LOST: RESULT.lost, PUSH: RESULT.push };
export const OG_FONT = 'Inter';
const FONT = `${OG_FONT}, 'Inter Variable', sans-serif`;

export const row = (style: object, ...children: (ReactElement | string | null | false)[]) =>
  h('div', { style: { display: 'flex', flexDirection: 'row', ...style } }, ...children.filter((c) => c !== null && c !== false));
export const col = (style: object, ...children: (ReactElement | string | null | false)[]) =>
  h('div', { style: { display: 'flex', flexDirection: 'column', ...style } }, ...children.filter((c) => c !== null && c !== false));
export const text = (style: object, s: string) => h('div', { style: { display: 'flex', ...style } }, s);

export function Wordmark(height: number, color: string) {
  const width = Math.round(height * ROAR_ASPECT);
  return h('svg', { width, height, viewBox: ROAR_VIEWBOX, xmlns: 'http://www.w3.org/2000/svg' },
    h('g', { fill: color }, ...ROAR_PATHS.map((p) => h('path', { d: p.d, transform: p.transform }))));
}

function Avatar(v: CardView, size: number, photoSrc?: string) {
  const ring = { width: size, height: size, borderRadius: size / 2, border: '4px solid #fff', flexShrink: 0 };
  return photoSrc
    ? h('img', { src: photoSrc, width: size, height: size, alt: '', style: { ...ring, objectFit: 'cover' } })
    : row({ ...ring, background: v.who.hue, alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: size * 0.38, fontWeight: 800 }, v.who.initials);
}

const headlineSize = (s: string, multi: boolean) => (multi ? 54 : s.length <= 26 ? 66 : s.length <= 52 ? 56 : 46);

/** The card. `photoSrc`: the handicapper's photo (a URL or data: URI); without it, initials on their colour. */
export function OgCard({ view: v, photoSrc }: { view: CardView; photoSrc?: string }): ReactElement {
  const statusChip = v.status
    ? text({ background: STATUS[v.status], color: '#fff', fontSize: 26, fontWeight: 800, letterSpacing: 2, padding: '8px 20px', borderRadius: 999 }, v.status)
    : null;

  const legs = v.multi
    ? col({ marginTop: 10 },
        ...v.legs.map((l) =>
          row({ alignItems: 'center', height: 38 },
            h('div', { style: { display: 'flex', width: 14, height: 14, borderRadius: 7, marginRight: 14, flexShrink: 0, background: l.result === 'pending' ? 'transparent' : RESULT[l.result], border: `3px solid ${RESULT[l.result]}` } }),
            text({ fontSize: 27, fontWeight: 600, color: INK, whiteSpace: 'nowrap', overflow: 'hidden' }, l.text))),
        v.more ? text({ fontSize: 24, fontWeight: 700, color: BLUE, marginLeft: 28, height: 32, alignItems: 'center' }, v.more) : null)
    : null;

  // A parlay's price is already in its headline ("3-leg parlay · +224").
  const price = v.price && !v.multi
    ? col({ alignItems: 'flex-end', flexShrink: 0, marginLeft: 24 },
        text({ fontSize: 20, fontWeight: 700, color: MUTED, letterSpacing: 1 }, v.price.label.toUpperCase()),
        text({ fontSize: 52, fontWeight: 800, color: BLUE, lineHeight: 1.05 }, v.price.text),
        v.altPrice ? text({ fontSize: 20, fontWeight: 600, color: MUTED, marginTop: 2 }, v.altPrice) : null)
    : null;

  return col(
    { width: OG_WIDTH, height: OG_HEIGHT, padding: '40px 48px', background: `linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DEEP} 100%)`, fontFamily: FONT, color: '#fff', boxSizing: 'border-box' },
    // Who made the call, and the brand.
    row({ alignItems: 'center', height: 84 },
      Avatar(v, 80, photoSrc),
      col({ marginLeft: 20, flexGrow: 1, minWidth: 0 },
        text({ fontSize: 36, fontWeight: 800, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden' }, v.who.name),
        text({ fontSize: 24, fontWeight: 500, opacity: 0.8, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden' }, `@${v.who.handle}${v.context ? ` · ${v.context}` : ''}`)),
      Wordmark(62, '#fff')),
    // The bet.
    col({ flexGrow: 1, marginTop: 22, marginBottom: 18, background: '#fff', borderRadius: 28, padding: v.multi ? '26px 40px' : '32px 40px', color: INK, minHeight: 0 },
      row({ alignItems: 'center', justifyContent: 'space-between' },
        text({ background: TINT, color: BLUE, fontSize: 22, fontWeight: 700, padding: '6px 16px', borderRadius: 999 }, v.kicker),
        statusChip),
      text({ fontSize: headlineSize(v.headline, v.multi), fontWeight: 800, lineHeight: 1.08, letterSpacing: -1, marginTop: v.multi ? 12 : 16 }, v.headline),
      legs,
      h('div', { style: { display: 'flex', flexGrow: 1 } }),
      row({ alignItems: 'flex-end', justifyContent: 'space-between' },
        text({ fontSize: 26, fontWeight: 600, color: MUTED, paddingBottom: 6 }, v.gameLine),
        price)),
    // The ask.
    row({ alignItems: 'center', justifyContent: 'space-between', height: 40 },
      text({ fontSize: 32, fontWeight: 800 }, TAGLINE),
      text({ fontSize: 24, fontWeight: 600, opacity: 0.75 }, 'roarbet.app')),
  );
}
