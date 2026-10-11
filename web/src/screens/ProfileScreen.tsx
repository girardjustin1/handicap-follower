import { useState } from 'react';
import ButtonBase from '@mui/material/ButtonBase';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import IosShareRounded from '@mui/icons-material/IosShareRounded';
import PersonAddAlt1Rounded from '@mui/icons-material/PersonAddAlt1Rounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import type { Appearance, BetIdea, Episode, Handicapper, Moment } from '../domain/types';
import { BET_TYPE_LABEL, fmtCount, fmtDay } from '../domain/format';
import { guestCredits, insights, ownPicks, pendingPicks, recordBreakdown, type PendingKind } from '../domain/derive';
import { BottomNav, HeadlineTabs, PillTabs, ProfileTopBar, Screen, type NavKey } from '../components/chrome';
import { BetRow, TimestampLink } from '../components/bet';
import { MomentPost } from '../components/feedItems';
import { PersonAvatar } from '../components/social';
import { HeartButton } from '../components/save';
import { BottomSheet } from '../components/settings';
import { RecordSheet } from '../components/record';
import { appUrl, shareUrl } from '../account/types';
import Snackbar from '@mui/material/Snackbar';

export type ProfileTab = 'bets' | 'posts' | 'insights' | 'show';

interface Props {
  handicapper: Handicapper;
  ideas: BetIdea[];
  moments: Moment[];
  /** Episodes the moments come from (each moment names its own). */
  episodes?: Episode[];
  videoAt?: (episode: Episode, t: number) => string;
  now: number;
  isFollowing?: boolean;
  initialTab?: ProfileTab;
  /** Show the cover/bio header (top of the profile) vs. the compact scrolled header. */
  collapsed?: boolean;
  onBack?: () => void;
  onFollow?: () => void;
  onOpenIdea?: (i: BetIdea) => void;
  onNavigate?: (k: NavKey) => void;
  /** Storybook: open the Pending sheet on Insights. */
  initialPendingOpen?: boolean;
  /**
   * "On the show": moments this handicapper is on someone else's show, or talked about on it
   * (handicapper_appearances). Null while loading. The tab is shown to handicappers without a
   * YouTube show of their own — the people who turn up on other people's.
   */
  appearances?: Appearance[] | null;
  appearancesError?: string | null;
  /** The show an episode belongs to ("You Better You Bet"); defaults to its host's YouTube label. */
  showName?: (episode: Episode) => string;
  /** Storybook: open the Record sheet (by league and bet type) on Insights. */
  initialRecordOpen?: boolean;
}

const PENDING_GROUPS: { kind: PendingKind; title: string; note: string }[] = [
  { kind: 'upcoming', title: 'Upcoming', note: 'The game hasn’t started. Graded after the final whistle.' },
  { kind: 'in_play', title: 'In play', note: 'The game is on, or a later leg is still to come.' },
  { kind: 'ruling', title: 'Needs a ruling', note: 'The game is over but we couldn’t grade it yet — usually a player who may not have played. Books void those bets; we check before calling it.' },
];

function Bar({ label, count, pct }: { label: string; count: number; pct: number }) {
  return (
    <Box sx={{ mb: 1.25 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{label}</Typography>
        <Typography variant="body2" color="text.secondary">{count} · {Math.round(pct * 100)}%</Typography>
      </Stack>
      <Box sx={{ height: 8, borderRadius: 4, bgcolor: 'background.subtle', overflow: 'hidden' }}>
        <Box sx={{ width: `${pct * 100}%`, height: '100%', borderRadius: 4, bgcolor: 'primary.main' }} />
      </Box>
    </Box>
  );
}

export function ProfileScreen({ handicapper: h, ideas, moments, episodes = [], videoAt, now, isFollowing = false, initialTab = 'bets', collapsed = false, onBack, onFollow, onOpenIdea, onNavigate, initialPendingOpen = false, appearances, appearancesError = null, showName = () => 'the show', initialRecordOpen = false }: Props) {
  const [pendingOpen, setPendingOpen] = useState(initialPendingOpen);
  const [recordOpen, setRecordOpen] = useState(initialRecordOpen);
  const [shareNote, setShareNote] = useState<string | null>(null);
  /** Native share sheet with this profile's link; on a laptop it copies the link instead. */
  const share = () =>
    void shareUrl({ url: appUrl(`#/capper/${h.id}`), title: `${h.name} on ROAR`, text: `${h.name} (@${h.handle}): every call, the current line and the record. Follow the call on ROAR.` }).then((note) => {
      if (note) setShareNote(note);
    });
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const [filter, setFilter] = useState<string>('all');
  const mine = ideas.filter((i) => i.handicapperId === h.id || i.guestId === h.id);
  const own = ownPicks(ideas, h.id);
  const stats = insights(ideas, h.id);
  const sportsTags = stats.sports.map((s) => `#${s.key}`).join(' ');
  const filters = [{ key: 'all', label: 'All' }, ...stats.sports.map((s) => ({ key: s.key, label: s.key })), { key: 'guest', label: 'From guests' }];
  const rows = filter === 'all' ? own : filter === 'guest' ? mine.filter((i) => i.attribution === 'guest' && i.guestId !== h.id) : own.filter((i) => i.legs[0].game.sport === filter);
  const myMoments = moments.filter((m) => m.handicapperId === h.id).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  // Bets said on someone else's show and credited here: where and when they were said.
  const credited = new Set(guestCredits(ideas, h.id).map((i) => i.id));
  const saidOn = (i: BetIdea) => {
    const m = moments.find((x) => x.id === i.momentId);
    const ep = m?.source.kind === 'youtube' ? episodes.find((e) => e.id === (m.source as { episodeId: string }).episodeId) : undefined;
    return { m, ep, t: m?.source.kind === 'youtube' ? m.source.t : null };
  };
  const hasShowTab = !h.sources.some((src) => src.kind === 'youtube');
  const first = h.name.split(' ')[0];

  const header = (
    <>
      <Box
        sx={{
          position: 'relative',
          height: 150,
          background: h.bannerUrl
            ? `linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 45%), center / cover no-repeat url("${h.bannerUrl}")`
            : `linear-gradient(135deg, ${h.hue} 0%, ${alpha(h.hue, 0.55)} 55%, #0E1220 100%)`,
        }}
      >
        <Stack direction="row" sx={{ position: 'absolute', inset: 0, p: 2, justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <IconButton aria-label="Back" onClick={onBack} sx={{ color: '#fff', bgcolor: 'rgba(0,0,0,0.25) !important' }}><ChevronLeftRounded /></IconButton>
          <Stack direction="row" spacing={1}>
            <HeartButton kind="capper" id={h.id} label={h.name} variant="image" />
            <IconButton aria-label={`Share ${h.name}'s profile`} onClick={share} sx={{ color: '#fff', bgcolor: 'rgba(0,0,0,0.25) !important' }}><IosShareRounded fontSize="small" /></IconButton>
          </Stack>
        </Stack>
        <Box sx={{ position: 'absolute', right: 20, bottom: -36, borderRadius: 99, border: 4, borderColor: 'background.default' }}>
          <PersonAvatar person={h} size={84} />
        </Box>
      </Box>
      <Box sx={{ px: 2.5, pt: 1.5 }}>
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
          {fmtCount(h.followers)} Followers{h.following > 0 ? ` · ${h.following} Following` : ''}
        </Typography>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 1 }}>
          <Typography variant="h4">{h.name}</Typography>
          <VerifiedRounded sx={{ color: 'primary.main', fontSize: 26 }} />
        </Stack>
        <Typography variant="body1" color="text.secondary">@{h.handle} · {h.tagline}</Typography>
        <Typography variant="body1" sx={{ mt: 1.5 }}>{h.bio}</Typography>
        {sportsTags && (
          <Typography variant="body1" sx={{ mt: 1 }}>
            Bets on <Box component="span" sx={{ color: 'primary.main', fontWeight: 600 }}>{sportsTags}</Box>
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
          Picks are pulled automatically from this handicapper's public shows and posts and are their opinions, not advice. Bet responsibly.
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          <Button
            fullWidth
            variant={isFollowing ? 'outlined' : 'contained'}
            onClick={onFollow}
            endIcon={isFollowing ? <CheckRounded /> : <PersonAddAlt1Rounded />}
            sx={isFollowing ? undefined : (t) => ({ bgcolor: alpha(t.palette.primary.main, 0.1), color: 'primary.main', '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.16) } })}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </Button>
          {h.sources.map((s) => (
            <IconButton key={s.label} aria-label={s.label} href={s.url} target="_blank" sx={{ bgcolor: 'background.subtle', width: 44, height: 40, borderRadius: 99 }}>
              {s.kind === 'youtube' ? <YouTube sx={{ color: '#FF0033' }} /> : <XIcon fontSize="small" />}
            </IconButton>
          ))}
        </Stack>
      </Box>
    </>
  );

  return (
    <Screen
      top={collapsed ? <ProfileTopBar person={h} subtitle={h.tagline} onBack={onBack} actions={<HeartButton kind="capper" id={h.id} label={h.name} variant="round" />} onShare={share} /> : undefined}
      nav={<BottomNav value="cappers" onChange={onNavigate} />}
    >
      {!collapsed && header}
      <HeadlineTabs<ProfileTab>
        value={tab}
        onChange={setTab}
        tabs={[{ key: 'bets', label: 'Bets' }, { key: 'posts', label: 'Posts' }, { key: 'insights', label: 'Insights' }, ...(hasShowTab ? [{ key: 'show' as const, label: 'On the show' }] : [])]}
      />

      {tab === 'bets' && (
        <>
          <PillTabs value={filter} onChange={setFilter} tabs={filters} />
          <Stack direction="row" sx={{ justifyContent: 'space-between', px: 2.5, py: 0.75 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Bet</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Best line now</Typography>
          </Stack>
          {rows.length ? rows.map((i) => {
            if (!credited.has(i.id)) return <BetRow key={i.id} idea={i} onOpen={() => onOpenIdea?.(i)} />;
            const { ep, t } = saidOn(i);
            return (
              <Box key={i.id}>
                <BetRow idea={i} onOpen={() => onOpenIdea?.(i)} />
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', pl: 12, pr: 2.5, mt: -1, pb: 1.25 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                    Said on {ep ? showName(ep) : 'a show'}{ep ? ` · ${fmtDay(ep.startedAt, now)}` : ''}
                  </Typography>
                  {ep && t !== null && videoAt && <TimestampLink t={t} href={videoAt(ep, t)} />}
                </Stack>
              </Box>
            );
          }) : (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>No bets here yet.</Typography>
          )}
        </>
      )}

      {tab === 'posts' &&
        myMoments.map((m) => {
          const ep = m.source.kind === 'youtube' ? episodes.find((e) => e.id === (m.source as { episodeId: string }).episodeId) : undefined;
          return (
            <MomentPost
              key={m.id}
              moment={m}
              author={h}
              ideas={m.ideaIds.map((id) => ideas.find((i) => i.id === id)).filter((i): i is BetIdea => !!i)}
              episode={ep}
              videoAt={ep && videoAt ? (t) => videoAt(ep, t) : undefined}
              now={now}
              followed={isFollowing}
              onOpenIdea={onOpenIdea}
            />
          );
        })}

      {tab === 'insights' && (
        <Box sx={{ px: 2.5, pb: 3 }}>
          <Typography variant="subtitle1" component="h2">The record</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Every pick. On record.{stats.push ? ' Won-lost-push.' : ''}</Typography>
          <Stack direction="row" spacing={1} sx={{ mb: 3 }}>
            {[
              { k: 'Bets named', v: String(stats.total) },
              { k: 'Record', v: `${stats.won}-${stats.lost}${stats.push ? `-${stats.push}` : ''}` },
              { k: 'Pending', v: String(stats.pending) },
            ].map((s) => {
              const open = s.k === 'Pending' && stats.pending > 0 ? () => setPendingOpen(true) : s.k === 'Record' && stats.won + stats.lost + stats.push > 0 ? () => setRecordOpen(true) : null;
              const tappable = !!open;
              const body = (
                <>
                  <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>{s.k}</Typography>
                    {tappable && <ChevronRightRounded sx={{ fontSize: 18, color: 'text.secondary', mr: -0.5 }} />}
                  </Stack>
                  <Typography variant="mono" component="div" noWrap sx={{ fontSize: s.v.length > 5 ? 18 : 22, lineHeight: '30px' }}>{s.v}</Typography>
                </>
              );
              const tile = { flex: 1, p: 1.5, borderRadius: 3, bgcolor: 'background.subtle', textAlign: 'left', display: 'block' } as const;
              return tappable ? (
                <ButtonBase key={s.k} onClick={open ?? undefined} aria-label={s.k === 'Pending' ? `Pending: ${stats.pending} bets. Show them` : `Record ${s.v}. Show it by league and bet type`} sx={tile}>{body}</ButtonBase>
              ) : (
                <Box key={s.k} sx={tile}>{body}</Box>
              );
            })}
          </Stack>
          <Typography variant="subtitle2" sx={{ mb: 1.25 }}>Sports</Typography>
          {stats.sports.map((s) => <Bar key={s.key} label={s.key} count={s.count} pct={s.pct} />)}
          <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1.25 }}>Bet types</Typography>
          {stats.betTypes.map((s) => <Bar key={s.key} label={BET_TYPE_LABEL[s.key]} count={s.count} pct={s.pct} />)}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
            {credited.size
              ? `Counts ${first}'s own bets, including ${credited.size} said as a guest on someone else's show — leans are left out. Updates with every episode.`
              : `Counts only ${first}'s own bets — guest picks and leans are left out. Updates with every episode.`}
          </Typography>
        </Box>
      )}
      {tab === 'show' && (
        <ShowClips name={first} appearances={appearances} error={appearancesError} showName={showName} videoAt={videoAt} now={now} />
      )}
      <Snackbar open={!!shareNote} autoHideDuration={2500} onClose={() => setShareNote(null)} message={shareNote} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} sx={{ position: 'absolute' }} />
      <RecordSheet open={recordOpen} onClose={() => setRecordOpen(false)} data={recordBreakdown(ideas, h.id)} name={first} />
      <PendingSheet
        open={pendingOpen}
        groups={pendingPicks(ideas, h.id, now)}
        total={stats.pending}
        onClose={() => setPendingOpen(false)}
        onOpenIdea={(i) => {
          setPendingOpen(false);
          onOpenIdea?.(i);
        }}
      />
    </Screen>
  );
}

/** The handicapper's ungraded picks, from the Pending tile on Insights. */
function PendingSheet({ open, groups, total, onClose, onOpenIdea }: {
  open: boolean;
  groups: Record<PendingKind, BetIdea[]>;
  total: number;
  onClose: () => void;
  onOpenIdea?: (i: BetIdea) => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} label={`Pending · ${total}`}>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 0.5 }}>
        <Typography variant="h6" component="h2">Pending · {total}</Typography>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>Calls that don’t have a result yet, so they’re not in the record.</Typography>
      <Box sx={{ maxHeight: '58vh', overflowY: 'auto', mx: -2.5 }}>
        {PENDING_GROUPS.filter((g) => groups[g.kind].length).map((g) => (
          <Box key={g.kind} component="section" aria-label={g.title} sx={{ pt: 1.5 }}>
            <Typography variant="overline" component="h3" sx={{ px: 2.5, color: 'text.secondary', lineHeight: 1.6 }}>
              {g.title} · {groups[g.kind].length}
            </Typography>
            <Typography variant="caption" component="p" sx={{ px: 2.5, color: 'text.secondary', mb: 0.5 }}>{g.note}</Typography>
            {groups[g.kind].map((i) => <BetRow key={i.id} idea={i} status={g.kind === 'upcoming' ? undefined : g.kind === 'in_play' ? 'in play' : 'needs a ruling'} onOpen={() => onOpenIdea?.(i)} />)}
          </Box>
        ))}
      </Box>
    </BottomSheet>
  );
}

/** "On You Better You Bet": every moment someone is on the show or talked about, newest show first. */
function ShowClips({ name, appearances, error, showName, videoAt, now }: {
  name: string;
  appearances: Appearance[] | null | undefined;
  error: string | null;
  showName: (episode: Episode) => string;
  videoAt?: (episode: Episode, t: number) => string;
  now: number;
}) {
  const list = appearances ?? [];
  const shows = [...new Set(list.map((a) => showName(a.episode)))];
  const heading = shows.length === 1 ? `On ${shows[0]}` : 'On the show';
  return (
    <Box component="section" aria-label={heading} sx={{ px: 2.5, pb: 3 }}>
      <Typography variant="subtitle1" component="h2">{heading}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Every time {name} is on air or talked about, from the show’s captions. Tap the time to watch from that second.
      </Typography>
      {error ? (
        <Typography variant="body2" color="error" sx={{ py: 2 }}>{error}</Typography>
      ) : appearances === null ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>Loading clips…</Typography>
      ) : !list.length ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
          No clips yet. When {name} is on a show we follow, or the host brings {name} up, the moment shows up here.
        </Typography>
      ) : (
        <Stack spacing={1.25}>
          {list.map((a) => (
            <Box key={a.id} component="article" sx={{ p: 1.5, borderRadius: 3, bgcolor: 'background.subtle' }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                <AppearanceChip kind={a.kind} />
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap>
                  {fmtDay(a.episode.startedAt, now)}
                </Typography>
                {videoAt && <TimestampLink t={a.t} href={videoAt(a.episode, a.t)} />}
              </Stack>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{a.episode.title}</Typography>
              <Typography variant="body2" color="text.secondary" component="blockquote" sx={{ m: 0, mt: 0.5 }}>“{a.quote}”</Typography>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

function AppearanceChip({ kind }: { kind: Appearance['kind'] }) {
  const onAir = kind === 'on_air';
  return (
    <Box
      component="span"
      sx={(t) => ({
        display: 'inline-block', px: 1, py: 0.25, borderRadius: 99, fontSize: 11, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', flexShrink: 0,
        color: onAir ? 'primary.main' : 'text.secondary', bgcolor: onAir ? alpha(t.palette.primary.main, 0.12) : 'background.default',
      })}
    >
      {onAir ? 'On air' : 'Mentioned'}
    </Box>
  );
}
