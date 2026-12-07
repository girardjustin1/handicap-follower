/**
 * Concept (owner, 2026-10-31): the Board filtered the way the Cappers list is — one sideways
 * chip row with sheets — instead of the Upcoming / Final and sport pill rows.
 *
 *   following  Status ▾ · ★ Following (on by default; off = everyone) · Bet type ▾ · sports
 *   cappers    Status ▾ · Cappers ▾ (People I follow / Everyone / pick cappers) · Bet type ▾ · sports
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import StarRounded from '@mui/icons-material/StarRounded';
import { ConceptBoardScreen as BoardScreen, type GameStatus } from '../boardShared/ConceptBoardScreen';
import { BetTypeSheet, Chip, betTypeLabel } from '../../components/capperControls';
import { BottomSheet, SheetBody } from '../../components/settings';
import { PersonAvatar } from '../../components/social';
import { kindOf, type OpenKind } from '../../domain/capperList';
import { gameKey } from '../../domain/derive';
import type { BetIdea, Handicapper } from '../../domain/types';

export type Version = 'following' | 'cappers';
/** Whose bets: the people you follow, everyone, or cappers you picked. */
export type Whose = { kind: 'following' } | { kind: 'everyone' } | { kind: 'picked'; ids: string[] };
export type Sheet = 'status' | 'types' | 'cappers' | null;

const ownerOf = (i: BetIdea) => (i.attribution === 'guest' && i.guestId ? i.guestId : i.handicapperId);
const WINDOW = 4 * 3_600_000;
const STATUS_LABEL: Record<GameStatus, string> = { live: 'Live', upcoming: 'Upcoming', final: 'Final' };

/** Live / Upcoming / Final for a game's picks, as the Board decides it without a score row. */
function statusOfGame(ideas: BetIdea[], startsAt: string, now: number): GameStatus {
  const t = Date.parse(startsAt);
  return t > now ? 'upcoming' : t + WINDOW > now && ideas.some((i) => i.result === 'pending') ? 'live' : 'final';
}

function Sheetish({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <BottomSheet open={open} onClose={onClose} label={title}>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h6" component="h2">{title}</Typography>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <SheetBody><Box sx={{ mx: -2.5 }}>{children}</Box></SheetBody>
    </BottomSheet>
  );
}

function Row({ on, onClick, title, hint, lead, role = 'radio' }: { on: boolean; onClick: () => void; title: string; hint?: string; lead?: React.ReactNode; role?: string }) {
  return (
    <ButtonBase role={role} aria-checked={on} onClick={onClick} sx={{ display: 'flex', width: '100%', gap: 1.5, textAlign: 'left', px: 2.5, py: 1.1 }}>
      {lead}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700 }} noWrap>{title}</Typography>
        {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
      </Box>
      {on && <CheckRounded sx={{ color: 'primary.main' }} />}
    </ButtonBase>
  );
}

export function BoardFiltersConcept({ version, ideas, handicappers, following, now, initial = {} }: {
  version: Version; ideas: BetIdea[]; handicappers: Handicapper[]; following: string[]; now: number;
  initial?: { whose?: Whose; status?: GameStatus; types?: OpenKind[]; sports?: string[]; sheet?: Sheet };
}) {
  const [whose, setWhose] = useState<Whose>(initial.whose ?? { kind: 'following' });
  const [types, setTypes] = useState<OpenKind[]>(initial.types ?? []);
  const [sports, setSports] = useState<string[]>(initial.sports ?? []);
  const [sheet, setSheet] = useState<Sheet>(initial.sheet ?? null);
  const [follows, setFollows] = useState(following);

  const inWhose = (i: BetIdea) =>
    whose.kind === 'everyone' ? true : whose.kind === 'following' ? follows.includes(ownerOf(i)) : whose.ids.includes(ownerOf(i));
  const inTypes = (i: BetIdea) => !types.length || types.includes(kindOf(i.betType));
  const inSports = (i: BetIdea) => !sports.length || i.legs.some((l) => sports.includes(l.game.sport));
  const filtered = ideas.filter((i) => inWhose(i) && inTypes(i) && inSports(i));

  // Status counts from what the other filters leave, one game per key (as the Board counts).
  const byGame = new Map<string, { startsAt: string; ideas: BetIdea[] }>();
  for (const i of filtered) for (const l of i.legs) {
    const k = gameKey(l.game); const g = byGame.get(k) ?? { startsAt: l.game.startsAt, ideas: [] };
    g.ideas.push(i); byGame.set(k, g);
  }
  const counts: Record<GameStatus, number> = { live: 0, upcoming: 0, final: 0 };
  for (const g of byGame.values()) counts[statusOfGame(g.ideas, g.startsAt, now)]++;
  const [statusPick, setStatus] = useState<GameStatus | null>(initial.status ?? null);
  const status: GameStatus = statusPick ?? (counts.live ? 'live' : 'upcoming');
  const allSports = [...new Set(ideas.flatMap((i) => i.legs.map((l) => l.game.sport)))];

  const pickable = handicappers.filter((h) => ideas.some((i) => ownerOf(i) === h.id));
  const whoseLabel = whose.kind === 'following' ? 'Following' : whose.kind === 'everyone' ? 'Everyone' : whose.ids.length === 1 ? (handicappers.find((h) => h.id === whose.ids[0])?.name ?? '1 capper') : `${whose.ids.length} cappers`;
  const down = <KeyboardArrowDownRounded sx={{ fontSize: 18, ml: -0.25 }} />;

  const chips = (
    <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      <Chip on={false} onClick={() => setSheet('status')} icon={<ScheduleRounded sx={{ fontSize: 18 }} />}>{STATUS_LABEL[status]} · {counts[status]}{down}</Chip>
      {version === 'following' ? (
        <Chip on={whose.kind === 'following'} onClick={() => setWhose(whose.kind === 'following' ? { kind: 'everyone' } : { kind: 'following' })} icon={<StarRounded sx={{ fontSize: 18 }} />}>Following</Chip>
      ) : (
        <Chip on={whose.kind !== 'everyone'} onClick={() => setSheet('cappers')} icon={<StarRounded sx={{ fontSize: 18 }} />}>{whoseLabel}{down}</Chip>
      )}
      <Chip on={types.length > 0} onClick={() => setSheet('types')}>{betTypeLabel(types)}{down}</Chip>
      {allSports.map((s) => <Chip key={s} on={sports.includes(s)} onClick={() => setSports(sports.includes(s) ? sports.filter((x) => x !== s) : [...sports, s])}>{s}</Chip>)}
    </Stack>
  );

  return (
    <>
      <BoardScreen
        ideas={filtered}
        handicappers={handicappers}
        now={now}
        hideFilters
        status={status}
        toolbar={chips}
        followedIds={whose.kind === 'following' ? undefined : follows}
        onFollow={(h) => setFollows((f) => (f.includes(h.id) ? f : [...f, h.id]))}
        onOpenIdea={() => {}}
      />
      <Sheetish open={sheet === 'status'} title="Games" onClose={() => setSheet(null)}>
        {(['live', 'upcoming', 'final'] as GameStatus[]).filter((s) => s !== 'live' || counts.live).map((s) => (
          <Row key={s} on={s === status} title={`${STATUS_LABEL[s]} · ${counts[s]}`} hint={s === 'live' ? 'Being played now' : s === 'upcoming' ? 'Not started yet: you can still bet these' : 'Finished, with results'} onClick={() => { setStatus(s); setSheet(null); }} />
        ))}
      </Sheetish>
      <BetTypeSheet open={sheet === 'types'} value={types} onChange={setTypes} onClose={() => setSheet(null)} title="Bet type" blurb="Show only these kinds of bets on the Board. Pick as many as you like." />
      <Sheetish open={sheet === 'cappers'} title="Whose bets" onClose={() => setSheet(null)}>
        <Row on={whose.kind === 'following'} title="People I follow" hint={`${follows.length} cappers`} onClick={() => { setWhose({ kind: 'following' }); setSheet(null); }} />
        <Row on={whose.kind === 'everyone'} title="Everyone" hint={`All ${pickable.length} cappers with bets`} onClick={() => { setWhose({ kind: 'everyone' }); setSheet(null); }} />
        <Typography variant="caption" component="div" sx={{ px: 2.5, pt: 1.5, pb: 0.5, color: 'text.secondary', fontWeight: 700 }}>Or pick cappers</Typography>
        {pickable.map((h) => {
          const ids = whose.kind === 'picked' ? whose.ids : [];
          const on = ids.includes(h.id);
          return (
            <Row key={h.id} role="checkbox" on={on} title={h.name} hint={follows.includes(h.id) ? 'Following' : `@${h.handle}`}
              lead={<PersonAvatar person={h} size={32} />}
              onClick={() => { const next = on ? ids.filter((x) => x !== h.id) : [...ids, h.id]; setWhose(next.length ? { kind: 'picked', ids: next } : { kind: 'following' }); }} />
          );
        })}
      </Sheetish>
    </>
  );
}
