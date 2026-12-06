import { createContext, useContext, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { createSvgIcon } from '@mui/material/utils';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import XIcon from '@mui/icons-material/X';
import HelpRounded from '@mui/icons-material/HelpRounded';
import LinkOffRounded from '@mui/icons-material/LinkOffRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import FormatQuoteRounded from '@mui/icons-material/FormatQuoteRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import type { BetIdea, Leg, Line, Moment, Sport } from '../domain/types';
import { BET_TYPE_LABEL, BOOKS, fmtKickoff, fmtLine, fmtPrice, fmtTimestamp } from '../domain/format';
import { bestLine, ideaHeadline, ideaTitle, movement } from '../domain/derive';
import { isParlay, legMarket } from '../domain/parlay';
import { ParlayCard } from './parlay';
import { HeartButton } from './save';
import { PlayerCircle, TeamCircle } from './teamCircle';
import { playerHeadshot, useSportsArt } from '../sports/art';

/**
 * When provided (the prototype), book buttons call this instead of following the link,
 * so we can show the hand-off without leaving the app.
 */
export const BookHandoffContext = createContext<((line: Line, selection: string) => void) | null>(null);

const SPORT_EMOJI: Record<Sport, string> = { NFL: '🏈', NCAAF: '🏈', MLB: '⚾️', NBA: '🏀', WNBA: '🏀', NHL: '🏒' };

export function SportTag({ sport, label }: { sport: Sport; label?: string }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 12, fontWeight: 700, color: 'text.secondary' }}>
      <span>{SPORT_EMOJI[sport]}</span>
      {sport}
      {label && <Box component="span" sx={{ fontWeight: 500 }}>· {label}</Box>}
    </Box>
  );
}

const overlap = (size: number) => ({ flexShrink: 0, '& > :last-of-type': { ml: `-${size * 0.22}px` } });
const ringed = (z: number) => ({ letterSpacing: '-0.02em', border: 2, borderColor: 'background.default', zIndex: z });

/**
 * Two team marks overlapped, like a ticker logo. With `sport` and sports art (the Storybook and
 * the prototype) each mark is the team's logo; otherwise its abbreviation, as on the real app.
 */
export function Matchup({ sport, away, home, size = 36 }: { sport?: string; away: string; home: string; size?: number }) {
  return (
    <Stack direction="row" sx={overlap(size)}>
      <TeamCircle sport={sport} abbr={away} size={size} hue="#0E1220" textScale={0.26} sx={ringed(1)} />
      <TeamCircle sport={sport} abbr={home} size={size} hue="#5B6478" textScale={0.26} sx={ringed(2)} />
    </Stack>
  );
}

/**
 * The mark for one leg, the same footprint as a Matchup. A player prop whose player the art
 * knows for certain shows the player with their team's logo; every other leg shows the matchup.
 */
export function LegMark({ leg, size = 36 }: { leg: Leg; size?: number }) {
  const { sport, awayAbbr, homeAbbr } = leg.game;
  const player = playerHeadshot(useSportsArt(), sport, leg.selection, [awayAbbr, homeAbbr]);
  if (!player) return <Matchup sport={sport} away={awayAbbr} home={homeAbbr} size={size} />;
  return (
    <Stack direction="row" sx={overlap(size)}>
      <PlayerCircle player={player} size={size} sx={ringed(1)} />
      <TeamCircle sport={sport} abbr={player.team} size={size} hue="#5B6478" textScale={0.26} sx={ringed(2)} />
    </Stack>
  );
}

export function MatchStatus({ idea }: { idea: BetIdea }) {
  const s = idea.match.status;
  const icon = s === 'matched' ? <CheckCircleRounded sx={{ fontSize: 14 }} /> : s === 'ambiguous' ? <HelpRounded sx={{ fontSize: 14 }} /> : <LinkOffRounded sx={{ fontSize: 14 }} />;
  const color = s === 'matched' ? 'tail.main' : s === 'ambiguous' ? 'pending.main' : 'text.disabled';
  const market = idea.match.market;
  // The engine doesn't always know which market it was (ambiguous ideas often carry none).
  const text = s === 'matched' ? (market ? `TheRundown · ${market}` : 'TheRundown') : s === 'ambiguous' ? (market ? `Check the market · ${market}` : 'Check the market') : 'Not on the board yet';
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color }}>
      {icon}
      <Typography variant="caption" sx={{ fontWeight: 600 }}>{text}</Typography>
    </Stack>
  );
}

export function BookButton({ line, compact = false, selection = '' }: { line: Line; compact?: boolean; selection?: string }) {
  const handoff = useContext(BookHandoffContext);
  const b = BOOKS[line.book];
  const { depth, url } = line.link;
  if (depth === 'none' || !url) {
    return (
      <Tooltip title={`No link for ${b.name} on this market yet`}>
        <span><Button size="small" disabled sx={{ minWidth: 0 }}>{compact ? b.short : 'No link'}</Button></span>
      </Tooltip>
    );
  }
  const slip = depth === 'slip';
  return (
    <Tooltip title={slip ? `Opens ${b.name} with this bet in your slip` : `Opens the game in ${b.name} — tap the line`}>
      <Button
        size="small"
        {...(handoff ? { onClick: () => handoff(line, selection) } : { href: url, target: '_blank', rel: 'noopener noreferrer' })}
        variant={slip ? 'contained' : 'outlined'}
        endIcon={!compact && <OpenInNewRounded sx={{ fontSize: '14px !important' }} />}
        sx={{ whiteSpace: 'nowrap', flex: compact ? undefined : 1, ...(slip ? { bgcolor: b.color, color: '#fff', '&:hover': { bgcolor: b.color, filter: 'brightness(0.94)' } } : { borderColor: b.color, color: b.color }) }}
      >
        {compact ? b.short : slip ? b.name : `${b.name} game`}
      </Button>
    </Tooltip>
  );
}

const RESULT_COLOR = { won: 'tail.main', lost: 'fade.main', push: 'text.secondary', pending: 'text.secondary' } as const;

/** WON / LOST / PUSH, once the bet is graded. Nothing while it's pending. */
export function ResultBadge({ result, size = 'md' }: { result: BetIdea['result']; size?: 'sm' | 'md' }) {
  if (result === 'pending') return null;
  return (
    <Box
      component="span"
      sx={(t) => ({
        display: 'inline-block', px: size === 'sm' ? 0.75 : 1, py: size === 'sm' ? 0 : 0.25, borderRadius: 99, fontWeight: 800, letterSpacing: '0.04em',
        fontSize: size === 'sm' ? 11 : 12, textTransform: 'uppercase', color: RESULT_COLOR[result],
        bgcolor: result === 'won' ? alpha(t.palette.tail.main, 0.12) : result === 'lost' ? alpha(t.palette.fade.main, 0.12) : 'background.subtle',
      })}
    >
      {result}
    </Box>
  );
}

/**
 * A bet idea. `saveable` adds its own ♡; inside a post the post's footer heart saves it instead.
 * A parlay gets the leg-by-leg card (closed); `now`, `capper` and `moment` feed it (where each
 * leg stands, "Cody's price", his bet link).
 */
export function BetIdeaCard({ idea, onOpen, saveable = true, now, capper, moment }: { idea: BetIdea; onOpen?: () => void; saveable?: boolean; now?: number; capper?: string; moment?: Moment }) {
  // Where the caller has no clock: when this card first rendered.
  const [mounted] = useState(() => Date.now());
  if (isParlay(idea)) return <ParlayCard idea={idea} now={now ?? mounted} variant="feed" saveable={saveable} capper={capper} moment={moment} onOpen={onOpen} />;
  return <SingleBetCard idea={idea} onOpen={onOpen} saveable={saveable} />;
}

function SingleBetCard({ idea, onOpen, saveable }: { idea: BetIdea; onOpen?: () => void; saveable: boolean }) {
  const leg = idea.legs[0];
  const best = bestLine(idea);
  const slips = idea.lines.filter((l) => l.book === 'draftkings' || l.book === 'fanduel');
  const isLean = idea.attribution === 'lean';

  return (
    <Box
      data-idea={idea.id}
      sx={(t) => ({
        mt: 1.25, borderRadius: 3, border: 1, overflow: 'hidden', position: 'relative',
        borderColor: isLean ? 'divider' : alpha(t.palette.primary.main, 0.25),
        bgcolor: isLean ? 'transparent' : alpha(t.palette.primary.main, 0.035),
        borderStyle: isLean ? 'dashed' : 'solid',
      })}
    >
      <ButtonBase onClick={onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', p: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5, pr: saveable ? 3.5 : 0 }}>
          <SportTag sport={leg.game.sport} label={BET_TYPE_LABEL[idea.betType]} />
          <Typography variant="caption" sx={{ fontWeight: 700, color: isLean ? 'text.secondary' : idea.attribution === 'guest' ? 'secondary.main' : 'primary.main' }}>
            {isLean ? 'LEAN' : idea.attribution === 'guest' ? `GUEST · ${idea.guestName?.toUpperCase()}` : 'BET IDEA'}
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          {idea.legs.length === 1 && <LegMark leg={leg} size={32} />}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" sx={{ lineHeight: 1.2 }}>{ideaTitle(idea)}</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              {idea.legs.map((l) => `${l.game.awayAbbr} @ ${l.game.homeAbbr}`).join(' · ')} · {fmtKickoff(leg.game.startsAt)}
            </Typography>
          </Box>
          {idea.result !== 'pending' ? (
            <ResultBadge result={idea.result} />
          ) : best && (
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="mono" component="div" sx={{ fontSize: 16 }}>
                {best.line !== null && idea.legs.length === 1 ? fmtLine(best.line, idea.betType) : fmtPrice(best.price)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {best.line !== null && idea.legs.length === 1 ? `${fmtPrice(best.price)} ` : ''}
                {BOOKS[best.book].short}
              </Typography>
            </Box>
          )}
        </Stack>
        {idea.reasons[0] && (
          <Stack direction="row" spacing={0.75} sx={{ mt: 1, color: 'text.secondary' }}>
            <FormatQuoteRounded sx={{ fontSize: 16, mt: '1px' }} />
            <Typography variant="caption" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {idea.reasons[0].text}
            </Typography>
          </Stack>
        )}
        <Box sx={{ mt: 1 }}><MatchStatus idea={idea} /></Box>
      </ButtonBase>
      {saveable && <HeartButton kind="idea" id={idea.id} label={ideaTitle(idea)} sx={{ position: 'absolute', top: 4, right: 4 }} />}
      {slips.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ px: 1.5, pb: 1.5 }}>
          {slips.map((l) => <BookButton key={l.book} line={l} selection={ideaTitle(idea)} />)}
        </Stack>
      )}
    </Box>
  );
}

/** One book's row: badge, name, a caption, the line and price, and its button. */
function BookRow({ l, caption, captionColor = 'text.secondary', best = false, lineText, selection }: { l: Line; caption: string; captionColor?: string; best?: boolean; lineText: string | null; selection: string }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ width: 36, height: 36, borderRadius: 18, bgcolor: BOOKS[l.book].color, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0 }}>
        {BOOKS[l.book].short}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {BOOKS[l.book].name}
          {best && <Box component="span" sx={{ ml: 0.75, color: 'tail.main', fontSize: 12 }}>★ Best</Box>}
        </Typography>
        <Typography variant="caption" sx={{ color: captionColor }}>{caption}</Typography>
      </Box>
      <Box sx={{ textAlign: 'right', mr: 0.5 }}>
        {lineText && <Typography variant="mono" component="div" sx={{ fontSize: 15 }}>{lineText}</Typography>}
        <Typography variant="mono" component="div" sx={{ fontSize: lineText ? 12 : 15, color: lineText ? 'text.secondary' : 'text.primary' }}>
          {fmtPrice(l.price)}
        </Typography>
      </Box>
      <BookButton line={l} compact selection={selection} />
    </Stack>
  );
}

/** A leg's line in its own terms: a spread has a sign; a total or a prop ("19.5" rush yds) doesn't; a moneyline has no line. */
const legLineText = (selection: string, line: number | null) => (line === null ? null : fmtLine(line, legMarket(selection) === 'Spread' ? 'spread' : 'total'));

/**
 * A teaser or parlay with no combined price: each leg's own price at each book,
 * and a plain note that the bet has to be built in the book.
 */
function LegLines({ idea }: { idea: BetIdea }) {
  const legLines = idea.legLines ?? [];
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 2, pb: 1 }}>
        No combined price — add the legs in your book{idea.betType === 'teaser' ? ', then switch your slip to Teaser' : ''}. Each leg's price on its own:
      </Typography>
      {idea.legs.map((leg, k) => {
        const lines = legLines[k] ?? [];
        return (
          <Box key={`${k}-${leg.selection}`}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, pt: 1.5, pb: 0.5 }}>
              <Typography variant="subtitle2" sx={{ flex: 1, minWidth: 0 }} noWrap>Leg {k + 1} · {leg.selection}</Typography>
              {leg.result && <ResultBadge result={leg.result} size="sm" />}
            </Stack>
            {lines.length === 0 ? (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 2, pb: 1 }}>No price for this leg yet.</Typography>
            ) : (
              lines.map((l) => <BookRow key={l.book} l={l} caption={`${leg.game.awayAbbr} @ ${leg.game.homeAbbr}`} lineText={legLineText(leg.selection, l.line)} selection={leg.selection} />)
            )}
          </Box>
        );
      })}
    </Box>
  );
}

/** Every book's line for a bet, best first — the "where is it now" list. */
export function LinesList({ idea }: { idea: BetIdea }) {
  const leg = idea.legs[0];
  const best = bestLine(idea);
  const multi = idea.legs.length > 1;
  if (!idea.lines.length && multi && idea.legLines?.some((l) => l.length)) return <LegLines idea={idea} />;
  if (!idea.lines.length) {
    return <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 2 }}>Not on the board yet. We'll match it when books post the line.</Typography>;
  }
  return (
    <Box>
      {idea.lines.map((l) => {
        const mv = multi ? null : movement(leg, idea.betType, l.line);
        return (
          <BookRow
            key={l.book}
            l={l}
            best={best?.book === l.book}
            caption={multi ? (idea.betType === 'teaser' ? 'Teaser price' : 'Parlay price') : mv === 'better' ? 'Better than on air' : mv === 'worse' ? 'Worse than on air' : mv === 'same' ? 'Same as on air' : 'Price'}
            captionColor={mv === 'better' ? 'tail.main' : mv === 'worse' ? 'fade.main' : 'text.secondary'}
            lineText={!multi && l.line !== null ? fmtLine(l.line, idea.betType) : null}
            selection={ideaTitle(idea)}
          />
        );
      })}
    </Box>
  );
}

/** A portfolio-style row: the bet on the left, where it stands now on the right. */
/** `status` replaces the line-movement caption (e.g. "in play", "needs a ruling"). */
export function BetRow({ idea, onOpen, status }: { idea: BetIdea; onOpen?: () => void; status?: string }) {
  const leg = idea.legs[0];
  const best = bestLine(idea);
  const mv = best && idea.legs.length === 1 ? movement(leg, idea.betType, best.line) : null;
  const resultColor = RESULT_COLOR[idea.result];
  return (
    <ButtonBase onClick={onOpen} sx={{ width: '100%', textAlign: 'left', px: 2.5, py: 1.5, gap: 1.5 }}>
      {idea.legs.length === 1 ? <LegMark leg={leg} /> : (
        <Box sx={{ width: 58, height: 36, borderRadius: 18, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800 }}>{idea.legs.length} legs</Box>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{ideaHeadline(idea)}</Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div">
          <SportTag sport={leg.game.sport} /> · {fmtKickoff(leg.game.startsAt)}
        </Typography>
      </Box>
      <Box sx={{ textAlign: 'right' }}>
        {idea.result !== 'pending' ? (
          <Typography variant="body2" sx={{ fontWeight: 800, color: resultColor, textTransform: 'uppercase' }}>{idea.result}</Typography>
        ) : best ? (
          <>
            <Typography variant="mono" component="div" sx={{ fontSize: 14, color: mv === 'better' ? 'tail.main' : mv === 'worse' ? 'fade.main' : 'text.primary' }}>
              {best.line !== null && idea.legs.length === 1 ? fmtLine(best.line, idea.betType) : fmtPrice(best.price)}
            </Typography>
            <Typography variant="caption" sx={{ color: mv === 'better' ? 'tail.main' : mv === 'worse' ? 'fade.main' : 'text.secondary' }}>
              {status ?? (mv === 'better' ? 'better now' : mv === 'worse' ? 'line moved' : 'available')}
            </Typography>
          </>
        ) : (
          <Typography variant="caption" color="text.disabled">no line</Typography>
        )}
      </Box>
    </ButtonBase>
  );
}

/** Discord's mark (Simple Icons, CC0). MUI has no Discord icon. */
export const DiscordMark = createSvgIcon(
  <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />,
  'Discord',
);

/** "Posted in #nfl-picks" with the Discord mark. Not a link: a notification never says which message it was. */
export function DiscordPostedIn({ channel }: { channel: string | null }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'text.secondary', fontSize: 12.5, fontWeight: 600 }}>
      <DiscordMark sx={{ fontSize: 14, color: '#5865F2' }} />
      {channel ? `Posted in #${channel}` : 'Posted in Discord'}
    </Box>
  );
}

/** "Posted on X" with the X mark, linking to the post (the X counterpart of TimestampLink). */
export function XPostLink({ url }: { url: string }) {
  return (
    <Box
      component="a"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'text.secondary', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline', color: 'text.primary' } }}
    >
      <XIcon sx={{ fontSize: 13, color: 'text.primary' }} />
      Posted on X
    </Box>
  );
}

export function TimestampLink({ t, href }: { t: number; href: string }) {
  return (
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, color: 'primary.main', fontWeight: 700, fontSize: 12.5, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
    >
      <PlayArrowRounded sx={{ fontSize: 16 }} />
      {fmtTimestamp(t)}
    </Box>
  );
}
