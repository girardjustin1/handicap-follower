/**
 * Building blocks for the front pages of this Storybook: Start here, Case study and
 * Architecture. One layout language for all of them: a hero, a short lead, numbered
 * steps, figures with captions, cards that open the next page.
 *
 * Everything sits inside `sb-unstyled` so Storybook's docs stylesheet leaves it alone,
 * and inside the app's light theme so type, colour and radius are ROAR's own.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import { ThemeProvider } from '@mui/material/styles';
import { lightTheme } from '../../theme/theme';

export const INK = '#090B12';
export const BLUE = '#2F4BFF';
export const BLUE_SOFT = '#7D93FF';
export const LIME = '#D7F45B';
export const LINE = '#E3E6EE';
export const MUTED = '#69728A';
export const TEXT = '#0E1220';
export const MONO = '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace';

/** A Storybook page or story by id: `sb('case-study-the-problem--docs')`. */
export const sb = (id: string) => `./?path=/${id.endsWith('--docs') ? 'docs' : 'story'}/${id}`;
const inside = (href: string) => href.startsWith('./?path=') || href.startsWith('#');

/* -------------------------------------------------------------------- Page --- */

export function Page({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={lightTheme}>
      <Box
        className="sb-unstyled"
        sx={{
          maxWidth: 1040,
          mx: 'auto',
          pb: 8,
          color: MUTED,
          fontFamily: lightTheme.typography.fontFamily,
          fontSize: 16,
          lineHeight: 1.55,
          WebkitFontSmoothing: 'antialiased',
          '& p': { m: 0 },
          '& b, & strong': { color: TEXT, fontWeight: 700 },
          '& code': { fontFamily: MONO, fontSize: '0.86em', bgcolor: '#E9ECF3', color: TEXT, px: 0.6, py: 0.2, borderRadius: 0.75 },
        }}
      >
        {children}
      </Box>
    </ThemeProvider>
  );
}

export function Eyebrow({ children, color = BLUE }: { children: ReactNode; color?: string }) {
  return <Box sx={{ fontSize: 12.5, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color }}>{children}</Box>;
}

export function SectionTitle({ children, id, eyebrow }: { children: ReactNode; id?: string; eyebrow?: string }) {
  return (
    <Box sx={{ mt: 8, mb: 1.25 }}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <Box component="h2" id={id} sx={{ m: 0, mt: eyebrow ? 0.75 : 0, fontSize: 28, lineHeight: 1.15, fontWeight: 800, letterSpacing: '-0.02em', color: TEXT }}>
        {children}
      </Box>
    </Box>
  );
}

export function SectionIntro({ children }: { children: ReactNode }) {
  return <Box sx={{ mb: 3, maxWidth: 720, fontSize: 17.5, '& p + p': { mt: 1.5 } }}>{children}</Box>;
}

/** The one sentence a page turns on. */
export function Lead({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ my: 4, maxWidth: 800, pl: 2.5, borderLeft: `4px solid ${BLUE}`, fontSize: 21, lineHeight: 1.4, color: '#3B4459', '& p + p': { mt: 1.5 } }}>
      {children}
    </Box>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return <Box sx={{ maxWidth: 720, fontSize: 16.5, '& p + p': { mt: 1.75 }, '& ul': { m: 0, mt: 1.5, pl: 2.5 }, '& li + li': { mt: 0.75 } }}>{children}</Box>;
}

export function Chip({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        px: 1.5,
        py: 0.5,
        borderRadius: 999,
        fontSize: 13.5,
        fontWeight: 650,
        whiteSpace: 'nowrap',
        ...(dark ? { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.16)' } : { color: '#3B4459', bgcolor: '#fff', border: `1px solid ${LINE}` }),
      }}
    >
      {children}
    </Box>
  );
}

/* --------------------------------------------------------------------- CTA --- */

type CtaKind = 'primary' | 'secondary' | 'link' | 'onDark';

/**
 * The one call to action. `primary` is the main thing to do in a section (at most one),
 * `secondary` an alternative, `link` everything else. The arrow says where it goes:
 * → stays in this Storybook, ↗ opens another site.
 */
export function Cta({ href, kind = 'link', children }: { href: string; kind?: CtaKind; children: ReactNode }) {
  const here = inside(href);
  const kinds = {
    primary: { px: 2.5, py: 1.25, color: '#fff', bgcolor: BLUE, '&:hover': { bgcolor: '#2540E0' } },
    secondary: { px: 2.5, py: 1.25, color: TEXT, bgcolor: '#fff', boxShadow: `inset 0 0 0 1px ${LINE}`, '&:hover': { boxShadow: `inset 0 0 0 1px #B8BFD0` } },
    onDark: { px: 2.5, py: 1.25, color: '#fff', bgcolor: 'rgba(255,255,255,0.1)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.22)', '&:hover': { bgcolor: 'rgba(255,255,255,0.16)' } },
    link: { py: 0.5, color: BLUE, '&:hover': { color: '#2540E0' } },
  } as const;
  return (
    <Box
      component="a"
      href={href}
      target={here ? '_top' : '_blank'}
      rel="noreferrer"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, borderRadius: 999, fontSize: 15, lineHeight: 1.2, fontWeight: 700, whiteSpace: 'nowrap', textDecoration: 'none', transition: 'all 100ms linear', ...kinds[kind] }}
    >
      {children}
      <span aria-hidden="true">{here ? '→' : '↗'}</span>
    </Box>
  );
}

export function CtaRow({ children }: { children: ReactNode }) {
  return <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2.25, rowGap: 1.25 }}>{children}</Box>;
}

/* -------------------------------------------------------------------- Hero --- */

/** The dark opening card of a front page: the brand's Ink, the brush art, one claim. */
export function Hero({
  eyebrow,
  title,
  lead,
  chips = [],
  art,
  actions,
  caption,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead: ReactNode;
  chips?: string[];
  art?: string;
  actions?: ReactNode;
  caption?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Box sx={{ mt: 1, mb: 4, overflow: 'hidden', borderRadius: 4, bgcolor: INK, color: '#fff' }}>
      <Box
        sx={{
          position: 'relative',
          px: { xs: 3, md: 5 },
          pt: { xs: 5, md: 6.5 },
          pb: { xs: 4.5, md: 6 },
          backgroundImage: art ? `linear-gradient(90deg, ${INK} 0%, ${INK} 50%, rgba(9,11,18,0.72) 66%, rgba(9,11,18,0.08) 88%), url(${art})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'right center',
        }}
      >
        <Box sx={{ maxWidth: 560 }}>
          <Eyebrow color={BLUE_SOFT}>{eyebrow}</Eyebrow>
          <Box component="h1" sx={{ m: 0, mt: 1.5, mb: 2, fontSize: { xs: 36, md: 48 }, lineHeight: 1.04, fontWeight: 800, letterSpacing: '-0.03em', color: '#fff' }}>
            {title}
          </Box>
          <Box sx={{ fontSize: 18.5, lineHeight: 1.45, color: '#C6CCDA', '& b': { color: '#fff' } }}>{lead}</Box>
          {chips.length > 0 && (
            <Box sx={{ mt: 2.5, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {chips.map((c) => (
                <Chip key={c} dark>{c}</Chip>
              ))}
            </Box>
          )}
          {actions && <Box sx={{ mt: 3.5 }}>{actions}</Box>}
        </Box>
        {children}
      </Box>
      {caption && <Box sx={{ borderTop: '1px solid rgba(255,255,255,0.1)', px: { xs: 3, md: 5 }, py: 1.5, fontSize: 14, color: '#9AA3B5' }}>{caption}</Box>}
    </Box>
  );
}

/** A plain page header for pages that are not a front door. */
export function PageHeader({ eyebrow, title, lead }: { eyebrow: string; title: ReactNode; lead?: ReactNode }) {
  return (
    <Box sx={{ mt: 2, mb: 4, pb: 4, borderBottom: `1px solid ${LINE}` }}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Box component="h1" sx={{ m: 0, mt: 1.25, fontSize: { xs: 34, md: 44 }, lineHeight: 1.06, fontWeight: 800, letterSpacing: '-0.03em', color: TEXT, maxWidth: 820 }}>
        {title}
      </Box>
      {lead && <Box sx={{ mt: 2, maxWidth: 720, fontSize: 19, lineHeight: 1.45, color: '#3B4459' }}>{lead}</Box>}
    </Box>
  );
}

/* ------------------------------------------------------------------- Stats --- */

export interface Stat {
  value: ReactNode;
  label: ReactNode;
  note?: ReactNode;
}

/** Big numbers with what they count. Every number carries its source in `note` or the caption. */
export function StatRow({ stats, caption, dark }: { stats: Stat[]; caption?: ReactNode; dark?: boolean }) {
  return (
    <Box sx={{ my: 3 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: `repeat(${Math.min(stats.length, 4)}, 1fr)` }, gap: 1.5 }}>
        {stats.map((s, i) => (
          <Box key={i} sx={{ p: 2.5, borderRadius: 3, ...(dark ? { bgcolor: INK, color: '#fff' } : { bgcolor: '#fff', border: `1px solid ${LINE}` }) }}>
            <Box sx={{ fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontSize: 34, lineHeight: 1, fontWeight: 700, letterSpacing: '-0.03em', color: dark ? LIME : TEXT }}>{s.value}</Box>
            <Box sx={{ mt: 1.25, fontSize: 14.5, fontWeight: 650, color: dark ? '#fff' : TEXT }}>{s.label}</Box>
            {s.note && <Box sx={{ mt: 0.5, fontSize: 13, color: dark ? '#9AA3B5' : MUTED }}>{s.note}</Box>}
          </Box>
        ))}
      </Box>
      {caption && <Box sx={{ mt: 1.25, fontSize: 13.5, color: MUTED }}>{caption}</Box>}
    </Box>
  );
}

/* ------------------------------------------------------------------- Steps --- */

export interface Step {
  label: string;
  title: string;
  body: ReactNode;
  href?: string;
  linkText?: string;
}

/** The story of the work as numbered steps, left to right. */
export function StepStrip({ steps, columns = 3 }: { steps: Step[]; columns?: 2 | 3 | 4 }) {
  return (
    <Box component="ol" sx={{ my: 3, p: 0, listStyle: 'none', display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: `repeat(${columns}, 1fr)` } }}>
      {steps.map((s, i) => (
        <Box component="li" key={s.title} sx={{ display: 'flex', flexDirection: 'column', p: 3, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box sx={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: INK, color: '#fff', fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>{i + 1}</Box>
            <Eyebrow>{s.label}</Eyebrow>
          </Box>
          <Box component="h3" sx={{ m: 0, mt: 2, mb: 1, fontSize: 19, lineHeight: 1.25, fontWeight: 750, letterSpacing: '-0.01em', color: TEXT }}>{s.title}</Box>
          <Box sx={{ mb: s.href ? 2 : 0, fontSize: 15 }}>{s.body}</Box>
          {s.href && (
            <Box sx={{ mt: 'auto' }}>
              <Cta href={s.href}>{s.linkText ?? 'Open'}</Cta>
            </Box>
          )}
        </Box>
      ))}
    </Box>
  );
}

/* ------------------------------------------------------------------- Cards --- */

export interface ExploreCard {
  eyebrow: string;
  title: string;
  body: ReactNode;
  href: string;
  linkText: string;
  meta?: string;
}

/** Where to go next: one card per section, in sidebar order. */
export function ExploreCards({ cards, columns = 2 }: { cards: ExploreCard[]; columns?: 2 | 3 }) {
  return (
    <Box sx={{ my: 3, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: `repeat(${columns}, 1fr)` } }}>
      {cards.map((c) => (
        <Box
          key={c.title}
          component="a"
          href={c.href}
          target={inside(c.href) ? '_top' : '_blank'}
          rel="noreferrer"
          sx={{ display: 'flex', flexDirection: 'column', p: 3, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}`, textDecoration: 'none', transition: 'box-shadow 100ms linear, border-color 100ms linear', '&:hover': { borderColor: BLUE, boxShadow: `0 0 0 1px ${BLUE}` } }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}>
            <Eyebrow>{c.eyebrow}</Eyebrow>
            {c.meta && <Box sx={{ fontSize: 13, fontWeight: 650, color: '#8A93A8' }}>{c.meta}</Box>}
          </Box>
          <Box component="h3" sx={{ m: 0, mt: 1.5, mb: 1, fontSize: 19, lineHeight: 1.25, fontWeight: 750, letterSpacing: '-0.01em', color: TEXT }}>{c.title}</Box>
          <Box sx={{ mb: 2.5, fontSize: 15, color: MUTED }}>{c.body}</Box>
          <Box sx={{ mt: 'auto', display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: 15, fontWeight: 700, color: BLUE }}>
            {c.linkText}
            <span aria-hidden="true">{inside(c.href) ? '→' : '↗'}</span>
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/* --------------------------------------------------------- Definition list --- */

/** A two-column list: a short name on the left, what it is on the right. */
export function DefList({ items, termWidth = 220 }: { items: { term: ReactNode; detail: ReactNode; href?: string; meta?: ReactNode }[]; termWidth?: number }) {
  return (
    <Box component="dl" sx={{ my: 3, overflow: 'hidden', borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}` }}>
      {items.map((it, i) => (
        <Box key={i} sx={{ display: 'grid', columnGap: 3, rowGap: 0.5, px: 3, py: 2, gridTemplateColumns: { xs: '1fr', md: `${termWidth}px 1fr` }, borderTop: i > 0 ? `1px solid ${LINE}` : 0 }}>
          <Box component="dt" sx={{ fontSize: 15, fontWeight: 700, color: TEXT }}>
            {it.href ? (
              <Box component="a" href={it.href} target={inside(it.href) ? '_top' : '_blank'} rel="noreferrer" sx={{ color: TEXT, textDecoration: 'none', '&:hover': { color: BLUE } }}>
                {it.term}
              </Box>
            ) : (
              it.term
            )}
            {it.meta && <Box sx={{ mt: 0.25, fontFamily: MONO, fontSize: 12.5, fontWeight: 600, color: '#8A93A8' }}>{it.meta}</Box>}
          </Box>
          <Box component="dd" sx={{ m: 0, fontSize: 15 }}>{it.detail}</Box>
        </Box>
      ))}
    </Box>
  );
}

/* ------------------------------------------------------------------ Figure --- */

/** One picture with a caption underneath. `tone` is the tile behind a device render. */
export function Figure({ src, alt, caption, tone = 'light', ratio = '16 / 9', fit = 'cover' }: { src: string; alt: string; caption?: ReactNode; tone?: 'light' | 'dark' | 'none'; ratio?: string; fit?: 'cover' | 'contain' }) {
  return (
    <Box component="figure" sx={{ my: 4, mx: 0 }}>
      <Box sx={{ overflow: 'hidden', borderRadius: 4, aspectRatio: ratio, bgcolor: tone === 'dark' ? INK : tone === 'light' ? '#E9ECF3' : 'transparent', border: tone === 'none' ? `1px solid ${LINE}` : 0 }}>
        <Box component="img" src={src} alt={alt} loading="lazy" sx={{ display: 'block', width: '100%', height: '100%', objectFit: fit }} />
      </Box>
      {caption && <Box component="figcaption" sx={{ mt: 1.25, fontSize: 14, color: MUTED }}>{caption}</Box>}
    </Box>
  );
}

/** Several pictures in a row under one caption. */
export function FigureRow({ shots, caption, ratio = '4 / 5', tone = 'light' }: { shots: { src: string; alt: string; label?: ReactNode }[]; caption?: ReactNode; ratio?: string; tone?: 'light' | 'dark' }) {
  return (
    <Box component="figure" sx={{ my: 4, mx: 0 }}>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: `repeat(${shots.length}, 1fr)` } }}>
        {shots.map((s) => (
          <Box key={s.src}>
            <Box sx={{ overflow: 'hidden', borderRadius: 4, aspectRatio: ratio, bgcolor: tone === 'dark' ? INK : '#E9ECF3' }}>
              <Box component="img" src={s.src} alt={s.alt} loading="lazy" sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} />
            </Box>
            {s.label && <Box sx={{ mt: 1, fontSize: 13.5, fontWeight: 650, color: TEXT }}>{s.label}</Box>}
          </Box>
        ))}
      </Box>
      {caption && <Box component="figcaption" sx={{ mt: 1.25, fontSize: 14, color: MUTED }}>{caption}</Box>}
    </Box>
  );
}

/* ---------------------------------------------------------------- Pipeline --- */

export interface PipeStep {
  name: string;
  what: ReactNode;
  by?: string;
  outside?: boolean;
}

/** A process as boxes joined by arrows. Dark boxes are services outside ROAR. */
export function Pipeline({ steps, caption }: { steps: PipeStep[]; caption?: ReactNode }) {
  return (
    <Box sx={{ my: 3 }}>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', md: `repeat(${steps.length}, 1fr)` } }}>
        {steps.map((s, i) => (
          <Box key={s.name} sx={{ position: 'relative', p: 2, borderRadius: 2.5, ...(s.outside ? { bgcolor: INK, color: '#fff' } : { bgcolor: '#fff', border: `1px solid ${LINE}` }) }}>
            <Box sx={{ fontFamily: MONO, fontSize: 11.5, fontWeight: 700, color: s.outside ? BLUE_SOFT : BLUE }}>{String(i + 1).padStart(2, '0')}</Box>
            <Box sx={{ mt: 0.75, fontSize: 16.5, fontWeight: 750, color: s.outside ? '#fff' : TEXT }}>{s.name}</Box>
            <Box sx={{ mt: 0.75, fontSize: 13.5, lineHeight: 1.4, color: s.outside ? '#C6CCDA' : MUTED }}>{s.what}</Box>
            {s.by && <Box sx={{ mt: 1.25, fontFamily: MONO, fontSize: 11.5, fontWeight: 600, color: s.outside ? '#9AA3B5' : '#8A93A8' }}>{s.by}</Box>}
            {i < steps.length - 1 && (
              <Box aria-hidden="true" sx={{ display: { xs: 'none', md: 'grid' }, position: 'absolute', zIndex: 1, top: '50%', right: -13, width: 18, height: 18, mt: '-9px', placeItems: 'center', borderRadius: '50%', bgcolor: '#F2F4F8', color: '#8A93A8', fontSize: 12, fontWeight: 800 }}>
                →
              </Box>
            )}
          </Box>
        ))}
      </Box>
      {caption && <Box sx={{ mt: 1.25, fontSize: 13.5, color: MUTED }}>{caption}</Box>}
    </Box>
  );
}

/* ---------------------------------------------------------------- Timeline --- */

export interface Phase {
  when: string;
  title: string;
  body: ReactNode;
  marks?: string[];
}

/** Dated phases, top to bottom. */
export function Timeline({ phases }: { phases: Phase[] }) {
  return (
    <Box sx={{ my: 3, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}`, overflow: 'hidden' }}>
      {phases.map((p, i) => (
        <Box key={p.title} sx={{ display: 'grid', columnGap: 3, rowGap: 0.5, px: 3, py: 2.5, gridTemplateColumns: { xs: '1fr', md: '150px 1fr' }, borderTop: i > 0 ? `1px solid ${LINE}` : 0 }}>
          <Box sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: BLUE, pt: 0.35 }}>{p.when}</Box>
          <Box>
            <Box sx={{ fontSize: 17, fontWeight: 750, color: TEXT }}>{p.title}</Box>
            <Box sx={{ mt: 0.5, fontSize: 15 }}>{p.body}</Box>
            {p.marks && p.marks.length > 0 && (
              <Box sx={{ mt: 1.25, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {p.marks.map((m) => (
                  <Box key={m} component="span" sx={{ px: 1, py: 0.25, borderRadius: 1, bgcolor: '#F2F4F8', fontFamily: MONO, fontSize: 12, fontWeight: 600, color: '#3B4459' }}>{m}</Box>
                ))}
              </Box>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/* ---------------------------------------------------------------- Decision --- */

export interface Option {
  letter: string;
  name: string;
  note?: ReactNode;
  chosen?: boolean;
  href?: string;
}

/**
 * One design decision: the question, the options that were built, the one that shipped
 * and why. Options link to their stories where the stories still exist.
 */
export function Decision({ when, title, question, options, outcome, shipped, why, whyDraft, children }: { when: string; title: string; question: ReactNode; options: Option[]; outcome: ReactNode; shipped?: string; /** The reason for the choice. */ why?: ReactNode; /** True while `why` was written after the fact and the owner has not confirmed it. Shows a Draft tag. */ whyDraft?: boolean; children?: ReactNode }) {
  return (
    <Box sx={{ my: 2, p: { xs: 2.5, md: 3.5 }, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}` }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 2, rowGap: 0.5 }}>
        <Box sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: BLUE }}>{when}</Box>
        {shipped && <Box sx={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 600, color: '#0E9F6E' }}>{shipped}</Box>}
      </Box>
      <Box component="h3" sx={{ m: 0, mt: 0.75, fontSize: 22, lineHeight: 1.2, fontWeight: 800, letterSpacing: '-0.015em', color: TEXT }}>{title}</Box>
      <Box sx={{ mt: 1, maxWidth: 720, fontSize: 15.5 }}>{question}</Box>
      <Box sx={{ mt: 2.5, display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', md: `repeat(${options.length === 4 ? 4 : Math.min(options.length, 3)}, 1fr)` } }}>
        {options.map((o) => {
          const body = (
            <>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box sx={{ width: 26, height: 26, flexShrink: 0, borderRadius: 1, display: 'grid', placeItems: 'center', fontFamily: MONO, fontSize: 13, fontWeight: 700, ...(o.chosen ? { bgcolor: BLUE, color: '#fff' } : { bgcolor: '#F2F4F8', color: '#3B4459' }) }}>{o.letter}</Box>
                <Box sx={{ fontSize: 15, fontWeight: 700, color: TEXT }}>{o.name}</Box>
                {o.chosen && <Box sx={{ ml: 'auto', px: 1, py: 0.2, borderRadius: 999, bgcolor: 'rgba(14,159,110,0.12)', color: '#0B7F58', fontSize: 11.5, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Shipped</Box>}
              </Box>
              {o.note && <Box sx={{ mt: 1, fontSize: 13.5, lineHeight: 1.4, color: MUTED }}>{o.note}</Box>}
              {o.href && <Box sx={{ mt: 1, fontSize: 13.5, fontWeight: 700, color: BLUE }}>See it →</Box>}
            </>
          );
          const sx = { display: 'block', p: 1.75, borderRadius: 2, textDecoration: 'none', border: `1px solid ${o.chosen ? BLUE : LINE}`, bgcolor: o.chosen ? 'rgba(47,75,255,0.04)' : '#fff' };
          return o.href ? (
            <Box key={o.letter + o.name} component="a" href={o.href} target="_top" sx={{ ...sx, '&:hover': { borderColor: BLUE } }}>{body}</Box>
          ) : (
            <Box key={o.letter + o.name} sx={sx}>{body}</Box>
          );
        })}
      </Box>
      {children}
      <Box sx={{ mt: 2.5, pt: 2, borderTop: `1px solid ${LINE}`, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '110px 1fr' }, columnGap: 2, rowGap: 0.5 }}>
        <Eyebrow>Decision</Eyebrow>
        <Box sx={{ fontSize: 15.5, color: '#3B4459' }}>{outcome}</Box>
        {why && (
          <>
            <Box sx={{ mt: { md: 1.5 } }}><Eyebrow>Why</Eyebrow></Box>
            <Box sx={{ mt: { md: 1.5 }, fontSize: 15.5, color: '#3B4459' }}>
              {why}
              {whyDraft && (
                <Box component="span" sx={{ display: 'inline-block', ml: 1, px: 1, py: 0.1, borderRadius: 999, bgcolor: '#FFF4D6', border: '1px solid #F1D48A', color: '#7A5200', fontSize: 11.5, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Draft · to confirm</Box>
              )}
            </Box>
          </>
        )}
      </Box>
    </Box>
  );
}

/* ---------------------------------------------------------------- Callouts --- */

/** A short aside: a constraint, a caveat, an honest note about what is not known. */
export function Note({ title, children, tone = 'info' }: { title?: string; children: ReactNode; tone?: 'info' | 'warn' | 'dark' }) {
  const tones = {
    info: { bgcolor: 'rgba(47,75,255,0.06)', border: '1px solid rgba(47,75,255,0.18)', color: '#3B4459' },
    warn: { bgcolor: 'rgba(183,121,31,0.08)', border: '1px solid rgba(183,121,31,0.25)', color: '#3B4459' },
    dark: { bgcolor: INK, border: 0, color: '#C6CCDA' },
  } as const;
  return (
    <Box sx={{ my: 3, p: 2.5, borderRadius: 3, maxWidth: 800, fontSize: 15.5, ...tones[tone], '& b': { color: tone === 'dark' ? '#fff' : TEXT } }}>
      {title && <Box sx={{ mb: 0.75 }}><Eyebrow color={tone === 'dark' ? BLUE_SOFT : tone === 'warn' ? '#8A5A12' : BLUE}>{title}</Eyebrow></Box>}
      {children}
    </Box>
  );
}

/** Two or three columns of short labelled statements (principles, sides of a problem). */
export function Columns({ items, columns = 3, dark }: { items: { label?: string; title: string; body: ReactNode }[]; columns?: 2 | 3 | 4; dark?: boolean }) {
  return (
    <Box sx={{ my: 3, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: `repeat(${columns}, 1fr)` } }}>
      {items.map((it) => (
        <Box key={it.title} sx={{ p: 3, borderRadius: 3, ...(dark ? { bgcolor: INK } : { bgcolor: '#fff', border: `1px solid ${LINE}` }) }}>
          {it.label && <Eyebrow color={dark ? BLUE_SOFT : BLUE}>{it.label}</Eyebrow>}
          <Box sx={{ mt: it.label ? 1.25 : 0, fontSize: 19, lineHeight: 1.25, fontWeight: 750, letterSpacing: '-0.01em', color: dark ? '#fff' : TEXT }}>{it.title}</Box>
          <Box sx={{ mt: 1, fontSize: 15, color: dark ? '#C6CCDA' : MUTED, '& b': { color: dark ? '#fff' : TEXT } }}>{it.body}</Box>
        </Box>
      ))}
    </Box>
  );
}

/**
 * Usage rules in two columns: what to do, and what not to do. The headings are the app's own
 * tail green and fade red (`palette.tail.main` and `palette.fade.main` in src/theme/theme.ts),
 * set large and bold, with a mark and a word so the colour is never the only signal.
 */
export function DoDont({ dos, donts }: { dos: ReactNode[]; donts: ReactNode[] }) {
  const sides = [
    { label: 'Do', mark: '✓', color: lightTheme.palette.tail.main, items: dos },
    { label: 'Don’t', mark: '✕', color: lightTheme.palette.fade.main, items: donts },
  ];
  return (
    <Box sx={{ my: 3, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
      {sides.map((s) => (
        <Box key={s.label} sx={{ p: 3, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}`, borderTop: `4px solid ${s.color}` }}>
          <Box component="h3" sx={{ m: 0, display: 'flex', alignItems: 'center', gap: 1, fontSize: 19, lineHeight: 1.25, fontWeight: 800, letterSpacing: '-0.01em', color: s.color }}>
            <span aria-hidden="true">{s.mark}</span>
            {s.label}
          </Box>
          <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5, fontSize: 15, color: '#3B4459', '& li + li': { mt: 1 } }}>
            {s.items.map((it, i) => <li key={i}>{it}</li>)}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/** The closing band of a page: where to go from here. */
export function NextUp({ label = 'Next', title, body, href, linkText }: { label?: string; title: string; body: ReactNode; href: string; linkText: string }) {
  return (
    <Box sx={{ mt: 8, p: { xs: 3, md: 4 }, borderRadius: 4, bgcolor: INK, display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: { md: 'center' }, justifyContent: 'space-between', gap: 3 }}>
      <Box sx={{ maxWidth: 620 }}>
        <Eyebrow color={BLUE_SOFT}>{label}</Eyebrow>
        <Box sx={{ mt: 1, fontSize: 24, lineHeight: 1.2, fontWeight: 800, letterSpacing: '-0.02em', color: '#fff' }}>{title}</Box>
        <Box sx={{ mt: 1, fontSize: 15.5, color: '#C6CCDA' }}>{body}</Box>
      </Box>
      <Cta href={href} kind="primary">{linkText}</Cta>
    </Box>
  );
}

/* ------------------------------------------------------------------ Phones --- */

export interface PhoneShot {
  src: string;
  alt: string;
  label?: ReactNode;
  note?: ReactNode;
  href?: string;
}

/**
 * Device renders standing side by side on one tile, each with a label underneath.
 * The pictures are iPhone 18 Pro renders of real stories (see devices/README.md).
 */
export function PhoneRow({ shots, caption, tone = 'dark' }: { shots: PhoneShot[]; caption?: ReactNode; tone?: 'dark' | 'light' | 'blue' }) {
  const tiles = {
    dark: { background: `radial-gradient(120% 90% at 50% 0%, #1B2552 0%, ${INK} 62%)` },
    blue: { background: `linear-gradient(160deg, ${BLUE} 0%, #1B2FB8 100%)` },
    light: { background: 'linear-gradient(180deg, #EEF1F8 0%, #DDE2EE 100%)' },
  } as const;
  const onDark = tone !== 'light';
  return (
    <Box component="figure" sx={{ my: 4, mx: 0 }}>
      <Box sx={{ borderRadius: 4, px: { xs: 2, md: 5 }, pt: { xs: 3, md: 5 }, pb: { xs: 2.5, md: 3.5 }, ...tiles[tone] }}>
        <Box sx={{ display: 'grid', gap: { xs: 1.5, md: 3.5 }, gridTemplateColumns: `repeat(${shots.length}, 1fr)`, alignItems: 'start', maxWidth: shots.length <= 2 ? 560 : shots.length === 3 ? 820 : 'none', mx: 'auto' }}>
          {shots.map((s) => {
            const body = (
              <>
                <Box component="img" src={s.src} alt={s.alt} loading="lazy" sx={{ display: 'block', width: '100%', height: 'auto', filter: 'drop-shadow(0 24px 30px rgba(0,0,0,0.38))' }} />
                {s.label && <Box sx={{ mt: 2, fontSize: 14.5, fontWeight: 700, color: onDark ? '#fff' : TEXT }}>{s.label}</Box>}
                {s.note && <Box sx={{ mt: 0.25, fontSize: 13, lineHeight: 1.4, color: onDark ? '#B4BCD0' : MUTED }}>{s.note}</Box>}
              </>
            );
            return s.href ? (
              <Box key={s.src} component="a" href={s.href} target="_top" sx={{ display: 'block', textDecoration: 'none', transition: 'transform 140ms ease', '&:hover': { transform: 'translateY(-4px)' } }}>{body}</Box>
            ) : (
              <Box key={s.src}>{body}</Box>
            );
          })}
        </Box>
      </Box>
      {caption && <Box component="figcaption" sx={{ mt: 1.25, fontSize: 14, color: MUTED }}>{caption}</Box>}
    </Box>
  );
}
