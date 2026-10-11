/**
 * The 1200×630 link-preview image for a shared profile (/api/og/capper/<slug>): avatar on
 * the left, name, @handle and tagline on the right, then three tiles — Record, Win %,
 * Calls — and the ask. Same rules as OgCard: createElement, Satori-safe flex boxes, inline
 * styles, sized images. Text is already cut to fit by `capperCardView`.
 */
import { createElement as h, type ReactElement } from 'react';
import { OG_FONT, OG_HEIGHT, OG_WIDTH, Wordmark, col, row, text } from './OgCard.js';
import { CAPPER_CTA, type CapperCardView } from './capper.js';

const BLUE = '#2F4BFF';
const BLUE_DEEP = '#1B2FC9';
const FONT = `${OG_FONT}, 'Inter Variable', sans-serif`;

function Avatar(v: CapperCardView, size: number, photoSrc?: string) {
  const ring = { width: size, height: size, borderRadius: size / 2, border: '7px solid #fff', flexShrink: 0 };
  return photoSrc
    ? h('img', { src: photoSrc, width: size, height: size, alt: '', style: { ...ring, objectFit: 'cover' } })
    : row({ ...ring, background: v.hue, alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: size * 0.36, fontWeight: 800 }, v.initials);
}

/** The verified tick, drawn (no icon font in Satori): a white disc with a blue check. */
function Tick(size: number) {
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', xmlns: 'http://www.w3.org/2000/svg', style: { flexShrink: 0, marginLeft: Math.round(size * 0.3) } },
    h('circle', { cx: 12, cy: 12, r: 11, fill: '#fff' }),
    h('path', { d: 'M7 12.5l3.2 3.2L17 9', stroke: BLUE, strokeWidth: 2.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }));
}

function Tile(label: string, value: string, last = false) {
  return col({ flexGrow: 1, flexBasis: 0, background: 'rgba(255,255,255,0.12)', borderRadius: 24, padding: '20px 26px', marginRight: last ? 0 : 18 },
    text({ fontSize: 22, fontWeight: 700, opacity: 0.8, letterSpacing: 1 }, label.toUpperCase()),
    text({ fontSize: 46, fontWeight: 800, marginTop: 4, letterSpacing: -1 }, value));
}

const nameSize = (s: string) => (s.length <= 16 ? 66 : s.length <= 22 ? 56 : 46);

/** The card. `photoSrc`: the handicapper's photo (URL or data: URI); without it, initials on their colour. */
export function CapperOgCard({ view: v, photoSrc }: { view: CapperCardView; photoSrc?: string }): ReactElement {
  const size = nameSize(v.name);
  return col(
    { width: OG_WIDTH, height: OG_HEIGHT, padding: '40px 56px 34px', boxSizing: 'border-box', background: `linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DEEP} 100%)`, fontFamily: FONT, color: '#fff' },
    row({ justifyContent: 'space-between', alignItems: 'center' }, Wordmark(46, '#fff'), text({ fontSize: 22, fontWeight: 600, opacity: 0.75 }, 'roarbet.app')),
    row({ alignItems: 'center', marginTop: 30 },
      Avatar(v, 210, photoSrc),
      col({ minWidth: 0, flexGrow: 1, marginLeft: 36 },
        row({ alignItems: 'center' },
          text({ fontSize: size, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.05, whiteSpace: 'nowrap' }, v.name),
          v.verified ? Tick(Math.round(size * 0.62)) : null),
        text({ fontSize: 28, fontWeight: 500, opacity: 0.85, marginTop: 8, whiteSpace: 'nowrap' }, `@${v.handle}`),
        v.tagline ? text({ fontSize: 28, fontWeight: 600, marginTop: 4, whiteSpace: 'nowrap' }, v.tagline) : null)),
    h('div', { style: { display: 'flex', flexGrow: 1 } }),
    row({},
      Tile('Record', v.record),
      Tile('Win %', v.winPct),
      Tile('Calls', v.calls, true)),
    text({ fontSize: 28, fontWeight: 800, marginTop: 22 }, CAPPER_CTA),
  );
}
