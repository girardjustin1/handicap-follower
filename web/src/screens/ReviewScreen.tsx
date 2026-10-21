import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes } from '@mui/material/styles';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import DoneAllRounded from '@mui/icons-material/DoneAllRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import FormatQuoteRounded from '@mui/icons-material/FormatQuoteRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import UndoRounded from '@mui/icons-material/UndoRounded';
import { BackButton, BigTitle, BottomSheet, Field, PageState, Pill, SettingsPage, StatusLine } from '../components/settings';
import { SportTag, TimestampLink } from '../components/bet';
import { PersonAvatar } from '../components/social';
import { Segmented } from '../components/chrome';
import type { BetType, Handicapper, Line, Person } from '../domain/types';
import { BET_TYPE_LABEL, BOOKS, fmtKickoff, fmtLine, fmtPrice } from '../domain/format';
import { ideaTitle } from '../domain/derive';
import { noteWithReason, REJECT_REASONS, type RejectReason } from '../domain/rejectReasons';
import type { ReviewReport } from '../domain/reviewReport';
import { ReviewReportRow } from '../components/reviewReport';
import {
  draftOf,
  filterOptions,
  isEmptyPatch,
  matchesFilters,
  patchFromDraft,
  useReviewQueue,
  validateDraft,
  whyFlagged,
  type ReviewApi,
  type ReviewDraft,
  type ReviewFilters,
  type ReviewItem,
} from '../live/review';

/**
 * The review queue (owner only): one bet idea the engine wasn't sure about per card —
 * the quote with a ▶ to that moment, what the engine pulled out of it, and today's
 * lines — then Confirm, Fix (edit, then confirm) or Reject. Friends only see
 * confirmed ideas. Keys on a laptop: C confirm · F fix · R reject · S skip · U undo.
 */
export function ReviewScreen({ api, handicappers, onBack, initialEditing = false, initialRejecting = false, initialRejectReason = null, initialFilters = {}, report: reportProp, initialReportOpen = false }: {
  /** Null (signed out / no Supabase) shows "Not available", like a non-admin. */
  api: ReviewApi | null;
  /** For the guest picker and avatars. */
  handicappers: Handicapper[];
  onBack?: () => void;
  initialEditing?: boolean;
  initialRejecting?: boolean;
  /** Storybook: a reason already picked in the Reject sheet. */
  initialRejectReason?: RejectReason | null;
  /** Last week's review report; omitted: loaded from the api (latestReport), null: none. */
  report?: ReviewReport | null;
  /** Storybook: the report sheet open. */
  initialReportOpen?: boolean;
  initialFilters?: ReviewFilters;
}) {
  const q = useReviewQueue(api);
  // The engine's weekly report, once the queue knows you're an admin.
  const [loadedReport, setLoadedReport] = useState<ReviewReport | null>(null);
  useEffect(() => {
    if (reportProp !== undefined || q.access !== 'admin' || !api) return;
    let live = true;
    api.latestReport().then((r) => live && setLoadedReport(r), () => undefined);
    return () => { live = false; };
  }, [api, q.access, reportProp]);
  const report = reportProp !== undefined ? reportProp : loadedReport;
  const [filters, setFilters] = useState<ReviewFilters>(initialFilters);
  const [editing, setEditing] = useState(initialEditing);
  const [rejecting, setRejecting] = useState(initialRejecting);
  const [picking, setPicking] = useState<keyof ReviewFilters | null>(null);

  const inFilter = useMemo(() => q.items.filter((x) => matchesFilters(x, filters)), [q.items, filters]);
  const pending = inFilter.filter((x) => x.status === 'needs_review');
  const current = pending[0] ?? null;
  const options = useMemo(() => filterOptions(q.items), [q.items]);
  const last = q.history[q.history.length - 1];
  const lastItem = last && q.items.find((x) => x.idea.id === last.id);

  // A new card closes the editor / sheet from the previous one.
  const currentId = current?.idea.id ?? null;
  const [shownId, setShownId] = useState(currentId);
  if (shownId !== currentId) {
    setShownId(currentId);
    if (shownId !== null) {
      setEditing(false);
      setRejecting(false);
    }
  }

  // Keyboard: C confirm · F fix · R reject · S skip · U / ⌘Z undo.
  useEffect(() => {
    if (q.access !== 'admin') return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (editing || rejecting || picking || q.busy) return;
      const k = e.key.toLowerCase();
      if ((k === 'z' && (e.metaKey || e.ctrlKey)) || (k === 'u' && !e.metaKey && !e.ctrlKey)) {
        if (q.history.length) {
          e.preventDefault();
          void q.undo();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || !current) return;
      if (k === 'c') void q.confirm(current.idea.id);
      else if (k === 'f' || k === 'e') setEditing(true);
      else if (k === 'r') setRejecting(true);
      else if (k === 's') q.skip(current.idea.id);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [q, current, editing, rejecting, picking]);

  const back = <BackButton onClick={onBack} />;
  if (q.access === 'checking') {
    return (
      <SettingsPage left={back} title="Review queue">
        <PageState status="loading" />
      </SettingsPage>
    );
  }
  if (q.access === 'denied') {
    return (
      <SettingsPage left={back}>
        <BigTitle sx={{ mt: 1 }}>Not available</BigTitle>
        <Typography sx={{ color: 'text.secondary', mt: 1.5, fontSize: 17, lineHeight: 1.45 }}>
          This page is only for the people who run ROAR. Nothing here is shown to your account.
        </Typography>
        <Pill tone="secondary" sx={{ mt: 3 }} onClick={onBack}>Back</Pill>
      </SettingsPage>
    );
  }
  if (q.access === 'error') {
    return (
      <SettingsPage left={back} title="Review queue">
        <PageState status="error" error={q.error ?? 'Couldn’t load the queue.'} onRetry={q.reload} />
      </SettingsPage>
    );
  }

  const filtered = Object.values(filters).some(Boolean);
  const done = inFilter.length - pending.length;
  const handicapperOf = (id: string, name: string): Person =>
    handicappers.find((h) => h.id === id) ?? { id, name, handle: id, hue: '#2F4BFF', kind: 'handicapper' };

  const footer = current && !editing ? (
    <>
    <StatusLine tone="error" sx={{ mt: 0, mb: 1.25 }}>{q.actionError}</StatusLine>
    <Stack direction="row" spacing={1}>
      <Pill tone="secondary" onClick={() => setRejecting(true)} disabled={!!q.busy} startIcon={<CloseRounded />} sx={{ flex: 1, color: 'fade.main' }} aria-keyshortcuts="R">
        Reject
      </Pill>
      <Pill tone="secondary" onClick={() => setEditing(true)} disabled={!!q.busy} startIcon={<EditRounded />} sx={{ flex: 1 }} aria-keyshortcuts="F">
        Fix
      </Pill>
      <Pill busy={q.busy === 'confirm'} busyLabel="Confirming" disabled={!!q.busy} onClick={() => void q.confirm(current.idea.id)} startIcon={<CheckRounded />} sx={{ flex: 1.25 }} aria-keyshortcuts="C">
        Confirm
      </Pill>
    </Stack>
    </>
  ) : undefined;

  return (
    <SettingsPage left={back} title="Review queue" footer={footer}>
      {report && <ReviewReportRow report={report} initialOpen={initialReportOpen} />}
      {q.items.length > 0 && (
        <>
          <Progress left={pending.length} total={inFilter.length} done={done} filtered={filtered} />
          <FilterBar filters={filters} options={options} onPick={setPicking} onClear={() => setFilters({})} />
        </>
      )}

      {last && lastItem && (
        <UndoBar
          text={`${last.action === 'confirm' ? 'Confirmed' : last.action === 'fix' ? 'Fixed and confirmed' : 'Rejected'} · ${ideaTitle(lastItem.idea)}`}
          busy={q.busy === 'undo'}
          onUndo={() => void q.undo()}
        />
      )}
      {/* With the action buttons hidden (editing, all done), errors show here instead of the footer. */}
      {!footer && <StatusLine tone="error" sx={{ mb: 1 }}>{q.actionError}</StatusLine>}

      {current ? (
        <ReviewCard
          key={current.idea.id}
          item={current}
          author={handicapperOf(current.handicapper.id, current.handicapper.name)}
          onSkip={pending.length > 1 && !editing ? () => q.skip(current.idea.id) : undefined}
        >
          {editing ? (
            <Editor
              item={current}
              handicappers={handicappers}
              busy={q.busy === 'fix'}
              onCancel={() => setEditing(false)}
              onSave={(patch) => void q.fix(current.idea.id, patch, handicappers)}
              onConfirmOnly={() => void q.confirm(current.idea.id)}
            />
          ) : (
            <Extracted item={current} />
          )}
        </ReviewCard>
      ) : (
        <AllDone filtered={filtered && q.items.some((x) => x.status === 'needs_review')} reviewed={q.history.length} onClear={() => setFilters({})} onBack={onBack} />
      )}

      {current && (
        <RejectSheet
          key={`reject-${current.idea.id}`}
          open={rejecting}
          initialReason={initialRejectReason}
          title={ideaTitle(current.idea)}
          busy={q.busy === 'reject'}
          onClose={() => setRejecting(false)}
          onReject={async (note) => {
            if (await q.reject(current.idea.id, note)) setRejecting(false);
          }}
        />
      )}
      <FilterSheet
        which={picking}
        options={options}
        filters={filters}
        onClose={() => setPicking(null)}
        onChange={(f) => {
          setFilters(f);
          setPicking(null);
        }}
      />
    </SettingsPage>
  );
}

// ---- progress & filters ----------------------------------------------------------------

function Progress({ left, total, done, filtered }: { left: number; total: number; done: number; filtered: boolean }) {
  return (
    <Box sx={{ mt: 0.5, mb: 1.5 }}>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Typography component="p" role="status" sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>
          {left} of {total} left
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {filtered ? 'in this filter' : done ? `${done} done` : 'needs review'}
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={total ? (done / total) * 100 : 100}
        aria-label="Reviewed so far"
        sx={(t) => ({ mt: 1, height: 6, borderRadius: 3, bgcolor: t.palette.background.subtle, '& .MuiLinearProgress-bar': { borderRadius: 3, bgcolor: t.palette.tail.main } })}
      />
    </Box>
  );
}

type Options = ReturnType<typeof filterOptions>;
const FILTER_LABEL: Record<keyof ReviewFilters, string> = { handicapper: 'Handicapper', episode: 'Show', betType: 'Bet type', match: 'Match' };
const MATCH_LABEL = { matched: 'Matched', ambiguous: 'Ambiguous', unmatched: 'Unmatched' } as const;

function optionLabel(which: keyof ReviewFilters, o: { value: string; label: string }) {
  if (which === 'betType') return BET_TYPE_LABEL[o.value as BetType];
  if (which === 'match') return MATCH_LABEL[o.value as keyof typeof MATCH_LABEL];
  return o.label;
}

function FilterBar({ filters, options, onPick, onClear }: { filters: ReviewFilters; options: Options; onPick: (k: keyof ReviewFilters) => void; onClear: () => void }) {
  const keys = Object.keys(FILTER_LABEL) as (keyof ReviewFilters)[];
  return (
    <Stack direction="row" spacing={0.75} sx={{ mx: -2.5, px: 2.5, mb: 1.5, overflowX: 'auto', '&::-webkit-scrollbar': { display: 'none' } }}>
      {keys.map((k) => {
        const value = filters[k];
        const o = value ? options[k].find((x) => x.value === value) : undefined;
        const text = value ? (o ? optionLabel(k, o) : String(value)) : FILTER_LABEL[k];
        return (
          <ButtonBase
            key={k}
            onClick={() => onPick(k)}
            aria-label={`${FILTER_LABEL[k]}: ${value ? text : 'all'}`}
            sx={(t) => ({
              flexShrink: 0, height: 34, px: 1.5, gap: 0.25, borderRadius: 99, fontSize: 14, fontWeight: 700, maxWidth: 200,
              bgcolor: value ? t.palette.text.primary : t.palette.background.subtle,
              color: value ? t.palette.background.default : t.palette.text.primary,
            })}
          >
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</Box>
            <KeyboardArrowDownRounded sx={{ fontSize: 18, mr: -0.5 }} />
          </ButtonBase>
        );
      })}
      {Object.values(filters).some(Boolean) && (
        <ButtonBase onClick={onClear} sx={{ flexShrink: 0, height: 34, px: 1.25, borderRadius: 99, fontSize: 14, fontWeight: 700, color: 'primary.main' }}>
          Clear
        </ButtonBase>
      )}
    </Stack>
  );
}

function FilterSheet({ which, options, filters, onClose, onChange }: {
  which: keyof ReviewFilters | null;
  options: Options;
  filters: ReviewFilters;
  onClose: () => void;
  onChange: (f: ReviewFilters) => void;
}) {
  if (!which) return null;
  const list = options[which];
  const row = (label: string, n: number | null, on: boolean, value: string | undefined) => (
    <ButtonBase
      key={label}
      onClick={() => onChange({ ...filters, [which]: value })}
      aria-pressed={on}
      sx={(t) => ({ width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 1.5, py: 1.25, borderRadius: '12px', bgcolor: on ? t.palette.background.subtle : 'transparent' })}
    >
      <Typography sx={{ flex: 1, fontWeight: on ? 800 : 600, fontSize: 16, overflowWrap: 'anywhere' }}>{label}</Typography>
      {n !== null && <Typography sx={{ color: 'text.secondary', fontSize: 15 }}>{n}</Typography>}
      <Box sx={{ width: 22, display: 'flex', color: 'primary.main' }}>{on && <CheckRounded />}</Box>
    </ButtonBase>
  );
  return (
    <BottomSheet open onClose={onClose} label={FILTER_LABEL[which]}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', mb: 1 }}>{FILTER_LABEL[which]}</Typography>
      <Box sx={{ maxHeight: 380, overflowY: 'auto', mx: -1 }}>
        {row('All', null, !filters[which], undefined)}
        {list.map((o) => row(optionLabel(which, o), o.n, filters[which] === o.value, o.value))}
      </Box>
    </BottomSheet>
  );
}

function UndoBar({ text, busy, onUndo }: { text: string; busy: boolean; onUndo: () => void }) {
  return (
    <Stack
      direction="row"
      spacing={1}
      role="status"
      sx={(t) => ({ alignItems: 'center', mb: 1.5, pl: 1.75, pr: 0.75, py: 0.75, borderRadius: '14px', bgcolor: alpha(t.palette.tail.main, 0.1) })}
    >
      <CheckRounded sx={{ fontSize: 18, color: 'tail.main' }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, fontWeight: 600 }} noWrap>{text}</Typography>
      <Pill tone="secondary" size="small" busy={busy} busyLabel="Undoing" onClick={onUndo} startIcon={<UndoRounded />} aria-keyshortcuts="U" sx={{ bgcolor: 'background.default' }}>
        Undo
      </Pill>
    </Stack>
  );
}

// ---- the card ---------------------------------------------------------------------------

const slideIn = keyframes`
  from { opacity: 0; transform: translateX(32px); }
  to { opacity: 1; transform: none; }
`;

const ET = 'America/New_York';
const showDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: ET });
/** "Oct 8 · You Better You Bet LIVE" — no second date when the title already has one. */
const showLine = (title: string, startedAt: string) => {
  const d = showDate(startedAt);
  const long = new Date(startedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: ET });
  return title.includes(d) || title.includes(long) ? title : `${d} · ${title}`;
};

function ReviewCard({ item, author, onSkip, children }: { item: ReviewItem; author: Person; onSkip?: () => void; children: ReactNode }) {
  const flags = whyFlagged(item);
  const t = item.moment.source.kind === 'youtube' ? item.moment.source.t : null;
  return (
    <Box
      component="article"
      aria-label={`Review: ${ideaTitle(item.idea)}`}
      sx={(th) => ({
        borderRadius: '20px', border: 1, borderColor: th.palette.divider, p: 2, mb: 1,
        animation: `${slideIn} 240ms cubic-bezier(.2,.8,.2,1)`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      })}
    >
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
        <PersonAvatar person={author} size={40} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 16 }} noWrap>{item.handicapper.name}</Typography>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }} noWrap>
            {item.episode ? showLine(item.episode.title, item.episode.startedAt) : `Post · ${showDate(item.moment.postedAt)}`}
          </Typography>
        </Box>
        {onSkip && (
          <ButtonBase onClick={onSkip} aria-keyshortcuts="S" sx={{ px: 1, py: 0.5, borderRadius: 99, fontSize: 13, fontWeight: 700, color: 'text.secondary' }}>
            Skip
          </ButtonBase>
        )}
      </Stack>

      {flags.length > 0 && (
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, mt: 1.5 }} aria-label="Why it needs review">
          {flags.map((f) => (
            <Box key={f} component="span" sx={(th) => ({ px: 1.1, py: 0.35, borderRadius: 99, fontSize: 12.5, fontWeight: 700, color: th.palette.pending.main, bgcolor: alpha(th.palette.pending.main, 0.12) })}>
              {f}
            </Box>
          ))}
          {item.sample && (
            <Box component="span" sx={{ px: 1.1, py: 0.35, borderRadius: 99, fontSize: 12.5, fontWeight: 700, color: 'text.secondary', bgcolor: 'background.subtle' }}>Sample</Box>
          )}
        </Stack>
      )}

      <Box component="blockquote" sx={(th) => ({ m: 0, mt: 1.75, pl: 1.5, borderLeft: `3px solid ${th.palette.primary.main}` })}>
        <Stack direction="row" spacing={0.5} sx={{ color: 'text.secondary', alignItems: 'center', mb: 0.25 }}>
          <FormatQuoteRounded sx={{ fontSize: 18 }} />
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{item.moment.source.kind === 'x' ? 'Posted on X' : item.moment.source.kind === 'discord' ? (item.moment.source.channel ? `Posted in #${item.moment.source.channel}` : 'Posted in Discord') : 'Said on air'}</Typography>
          {t !== null && item.momentUrl && <Box sx={{ ml: 'auto !important' }}><TimestampLink t={t} href={item.momentUrl} /></Box>}
        </Stack>
        <Typography sx={{ fontSize: 16, lineHeight: 1.5 }}>{item.moment.text}</Typography>
        {t === null && item.momentUrl && (
          <Box component="a" href={item.momentUrl} target="_blank" rel="noopener noreferrer" sx={{ fontSize: 13, fontWeight: 700, color: 'primary.main' }}>Open the post</Box>
        )}
      </Box>

      <Box sx={{ mt: 2, pt: 1.75, borderTop: 1, borderColor: 'divider' }}>{children}</Box>

      {item.idea.reasons.length > 0 && (
        <Box sx={{ mt: 2, pt: 1.75, borderTop: 1, borderColor: 'divider' }}>
          <Label>Why</Label>
          <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.25 }}>
            {item.idea.reasons.map((r, i) => (
              <Typography component="li" variant="body2" key={i} sx={{ lineHeight: 1.45 }}>
                {r.text}
                {r.t !== undefined && item.episode && item.momentUrl && (
                  <Box component="span" sx={{ ml: 0.75, display: 'inline-flex', verticalAlign: 'middle' }}>
                    <TimestampLink t={r.t} href={item.momentUrl.replace(/([?&]t=)\d+s/, `$1${r.t}s`)} />
                  </Box>
                )}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}

    </Box>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.75 }}>{children}</Typography>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ py: 0.75, alignItems: 'baseline' }}>
      <Typography variant="body2" sx={{ width: 92, flexShrink: 0, color: 'text.secondary' }}>{label}</Typography>
      <Box sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{children}</Box>
    </Stack>
  );
}

const MATCH_TEXT = { matched: 'Matched', ambiguous: 'Ambiguous', unmatched: 'Unmatched' } as const;

/** What the engine pulled out of the moment, and where the lines are now. */
function Extracted({ item }: { item: ReviewItem }) {
  const i = item.idea;
  const who =
    i.attribution === 'own' ? `${item.handicapper.name}’s own bet` : i.attribution === 'guest' ? `Guest · ${i.guestName ?? 'no name'}` : `Lean${i.guestName ? ` · ${i.guestName}` : ''} (an opinion)`;
  return (
    <>
      <Label>What the engine heard</Label>
      <Typography component="h2" sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, mb: 0.5 }}>{ideaTitle(i)}</Typography>
      <Fact label="Bet type">{BET_TYPE_LABEL[i.betType]}{i.teaserPoints ? ` · ${i.teaserPoints} pts` : ''}</Fact>
      {i.legs.map((l, n) => (
        <Fact key={n} label={i.legs.length > 1 ? `Leg ${n + 1}` : 'Game'}>
          <Box>{i.legs.length > 1 ? l.selection : `${l.game.away} @ ${l.game.home}`}</Box>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 500 }}>
            <SportTag sport={l.game.sport} /> · {i.legs.length > 1 ? `${l.game.awayAbbr} @ ${l.game.homeAbbr} · ` : ''}{fmtKickoff(l.game.startsAt)}
          </Typography>
        </Fact>
      ))}
      <Fact label={i.legs.length > 1 ? 'Stated lines' : 'Stated line'}>
        {i.legs.some((l) => l.statedLine !== null)
          ? i.legs.map((l) => (l.statedLine === null ? '—' : fmtLine(l.statedLine, i.betType))).join(' · ')
          : <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>None said</Box>}
      </Fact>
      <Fact label="Stated price">
        {i.statedPrice !== null ? <Typography variant="mono" component="span">{fmtPrice(i.statedPrice)}</Typography> : <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>None said</Box>}
      </Fact>
      <Fact label="Who">{who}{item.guest && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}> · on ROAR</Box>}</Fact>
      <Fact label="Match">
        <Box component="span" sx={{ color: i.match.status === 'matched' ? 'tail.main' : i.match.status === 'ambiguous' ? 'pending.main' : 'text.secondary' }}>{MATCH_TEXT[i.match.status]}</Box>
        {i.match.market ? ` · TheRundown ${i.match.market}` : ''}
      </Fact>
      {item.result !== 'pending' && <Fact label="Graded">{item.result === 'won' ? 'Won' : item.result === 'lost' ? 'Lost' : 'Push'}</Fact>}
      <Box sx={{ mt: 1.25 }}>
        <Label>Lines {item.sample ? '(sample)' : item.linesAsOf ? `· ${fmtKickoff(item.linesAsOf)} ET` : ''}</Label>
        {item.legLines ? (
          item.legLines.map((ls, n) => (
            <Box key={n} sx={{ mb: 1 }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>{i.legs[n].selection}</Typography>
              <BookLines lines={ls} betType={i.betType} />
            </Box>
          ))
        ) : (
          <BookLines lines={i.lines} betType={i.betType} />
        )}
      </Box>
    </>
  );
}

function BookLines({ lines, betType }: { lines: Line[]; betType: BetType }) {
  if (!lines.length) return <Typography variant="body2" sx={{ color: 'text.secondary' }}>No book prices stored.</Typography>;
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 0.75 }}>
      {lines.map((l) => (
        <Stack key={l.book} direction="row" spacing={1} sx={{ alignItems: 'center', px: 1, py: 0.75, borderRadius: '12px', bgcolor: 'background.subtle' }}>
          <Box sx={{ width: 30, height: 30, borderRadius: 15, bgcolor: BOOKS[l.book].color, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 800, flexShrink: 0 }}>
            {BOOKS[l.book].short}
          </Box>
          <Typography variant="mono" component="div" sx={{ fontSize: 14, lineHeight: 1.2 }}>
            {l.line !== null && <Box component="span" sx={{ mr: 0.75 }}>{fmtLine(l.line, betType)}</Box>}
            <Box component="span" sx={{ color: l.line !== null ? 'text.secondary' : 'text.primary' }}>{fmtPrice(l.price)}</Box>
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

// ---- fix --------------------------------------------------------------------------------

const BET_TYPES = Object.keys(BET_TYPE_LABEL) as BetType[];

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={on}
      sx={(t) => ({
        height: 34, px: 1.5, borderRadius: 99, fontSize: 14, fontWeight: 700,
        bgcolor: on ? t.palette.text.primary : t.palette.background.subtle,
        color: on ? t.palette.background.default : t.palette.text.primary,
      })}
    >
      {children}
    </ButtonBase>
  );
}

function Editor({ item, handicappers, busy, onCancel, onSave, onConfirmOnly }: {
  item: ReviewItem;
  handicappers: Handicapper[];
  busy: boolean;
  onCancel: () => void;
  onSave: (patch: ReturnType<typeof patchFromDraft>) => void;
  /** Nothing changed: confirm as it is. */
  onConfirmOnly: () => void;
}) {
  const [d, setD] = useState<ReviewDraft>(() => draftOf(item));
  const [tried, setTried] = useState(false);
  const errors = validateDraft(d);
  const shown = tried ? errors : {};
  const set = (p: Partial<ReviewDraft>) => setD((x) => ({ ...x, ...p }));
  const setLeg = (id: string, p: Partial<ReviewDraft['legs'][number]>) => setD((x) => ({ ...x, legs: x.legs.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const guests = handicappers.filter((h) => h.id !== item.handicapper.id);
  const patch = patchFromDraft(item, d);
  const unchanged = isEmptyPatch(patch);
  const save = () => {
    setTried(true);
    if (Object.keys(errors).length) return;
    if (unchanged) onConfirmOnly();
    else onSave(patch);
  };

  return (
    <Box component="form" aria-label="Fix this bet" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Label>Fix what the engine heard</Label>

      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>Bet type</Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, mb: 2 }}>
        {BET_TYPES.map((b) => <Chip key={b} on={d.betType === b} onClick={() => set({ betType: b })}>{BET_TYPE_LABEL[b]}</Chip>)}
      </Stack>

      {d.legs.map((l, n) => {
        const game = item.idea.legs[n].game;
        return (
          <Box key={l.id} sx={{ mb: 2.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>
              {d.legs.length > 1 ? `Leg ${n + 1} · ` : ''}{game.awayAbbr} @ {game.homeAbbr}
            </Typography>
            <Field
              label="Selection"
              value={l.selection}
              onChange={(e) => setLeg(l.id, { selection: e.target.value })}
              error={!!shown[`leg:${l.id}:selection`]}
              helperText={shown[`leg:${l.id}:selection`]}
              autoFocus={n === 0}
            />
            <Field
              label="Stated line"
              placeholder="None said"
              value={l.statedLine}
              onChange={(e) => setLeg(l.id, { statedLine: e.target.value })}
              error={!!shown[`leg:${l.id}:line`]}
              helperText={shown[`leg:${l.id}:line`] ?? 'The number said on air, e.g. -3.5 or 47'}
              slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': `Stated line${d.legs.length > 1 ? `, leg ${n + 1}` : ''}` } }}
              sx={{ mt: 2 }}
            />
          </Box>
        );
      })}

      <Field
        label="Stated price"
        placeholder="None said"
        value={d.statedPrice}
        onChange={(e) => set({ statedPrice: e.target.value })}
        error={!!shown.price}
        helperText={shown.price ?? 'American odds, e.g. -110 or +120'}
        sx={{ mb: 2.5 }}
      />

      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>Whose call</Typography>
      <Box sx={{ mx: -2 }}>
        <Segmented
          label="Whose call"
          value={d.attribution}
          onChange={(a) => set({ attribution: a })}
          options={[{ key: 'own', label: 'Own bet' }, { key: 'guest', label: 'Guest' }, { key: 'lean', label: 'Lean' }]}
        />
      </Box>
      {d.attribution !== 'own' && (
        <>
          <Field
            label={d.attribution === 'guest' ? 'Guest’s name' : 'Who said it (if not the host)'}
            value={d.guestName}
            onChange={(e) => set({ guestName: e.target.value })}
            error={!!shown.guest}
            helperText={shown.guest}
            sx={{ mt: 0.5 }}
          />
          <Typography variant="body2" sx={{ fontWeight: 700, mt: 1.5, mb: 0.75 }}>Their ROAR profile</Typography>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            <Chip on={!d.guestHandicapper} onClick={() => set({ guestHandicapper: '' })}>None</Chip>
            {guests.map((h) => (
              <Chip key={h.id} on={d.guestHandicapper === h.id} onClick={() => set({ guestHandicapper: h.id, guestName: d.guestName || h.name })}>{h.name}</Chip>
            ))}
          </Stack>
        </>
      )}

      <Stack direction="row" spacing={1} sx={{ mt: 2.5 }}>
        <Pill tone="secondary" disabled={busy} onClick={onCancel} sx={{ flex: 1 }}>Cancel</Pill>
        <Pill type="submit" busy={busy} busyLabel="Saving" sx={{ flex: 2 }}>{unchanged ? 'Confirm as is' : 'Save and confirm'}</Pill>
      </Stack>
    </Box>
  );
}

// ---- reject & done ------------------------------------------------------------------------

function RejectSheet({ open, title, busy, onClose, onReject, initialReason = null }: { open: boolean; title: string; busy: boolean; onClose: () => void; onReject: (note: string) => void; initialReason?: RejectReason | null }) {
  const [note, setNote] = useState('');
  // Why, in one tap: saved with the decision so the engine's review report (and later a model)
  // can learn what isn't a pick. Optional, so Reject is never blocked.
  const [reason, setReason] = useState<RejectReason | null>(initialReason);
  const hint = REJECT_REASONS.find((r) => r.key === reason)?.hint;
  return (
    <BottomSheet open={open} onClose={busy ? () => {} : onClose} label="Reject this bet">
      <Typography sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>Reject {title}?</Typography>
      <Typography sx={{ color: 'text.secondary', mt: 0.75 }}>Nobody will see it. You can undo straight after.</Typography>
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Why? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>Helps ROAR learn what isn’t a pick</Box></Typography>
      <Box role="radiogroup" aria-label="Why reject" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {REJECT_REASONS.map((r) => (
          <Chip key={r.key} on={reason === r.key} onClick={() => setReason(reason === r.key ? null : r.key)}>{r.label}</Chip>
        ))}
      </Box>
      {hint && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>{hint}</Typography>}
      <Field label="Note (optional)" placeholder="Anything else worth saying" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mt: 2 }} slotProps={{ htmlInput: { maxLength: 980 } }} />
      <Stack spacing={1} sx={{ mt: 2 }}>
        <Pill tone="danger" fullWidth busy={busy} busyLabel="Rejecting" onClick={() => onReject(noteWithReason(reason, note))}>Reject</Pill>
        <Pill tone="secondary" fullWidth disabled={busy} onClick={onClose} sx={{ bgcolor: 'transparent !important' }}>Cancel</Pill>
      </Stack>
    </BottomSheet>
  );
}

function AllDone({ filtered, reviewed, onClear, onBack }: { filtered: boolean; reviewed: number; onClear: () => void; onBack?: () => void }) {
  return (
    <Box sx={{ textAlign: 'center', pt: 5 }}>
      <Box sx={(t) => ({ width: 88, height: 88, borderRadius: 44, mx: 'auto', display: 'grid', placeItems: 'center', bgcolor: alpha(t.palette.tail.main, 0.12), color: 'tail.main' })}>
        <DoneAllRounded sx={{ fontSize: 44 }} />
      </Box>
      <BigTitle sx={{ mt: 2.5 }}>{filtered ? 'Nothing left here' : 'All caught up'}</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1, fontSize: 16 }}>
        {filtered ? 'Every idea in this filter is reviewed.' : reviewed ? `You reviewed ${reviewed} this time. Nothing else is waiting.` : 'Nothing is waiting for review.'}
      </Typography>
      <Pill tone="secondary" sx={{ mt: 3 }} onClick={filtered ? onClear : onBack}>{filtered ? 'Clear filters' : 'Back to Account'}</Pill>
    </Box>
  );
}
