import { useRef, useState, type ReactNode, type Ref } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import InputBase from '@mui/material/InputBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, type Theme } from '@mui/material/styles';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ChatBubbleRounded from '@mui/icons-material/ChatBubbleRounded';
import ReplyRounded from '@mui/icons-material/ReplyRounded';
import FavoriteBorderRounded from '@mui/icons-material/FavoriteBorderRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import SendRounded from '@mui/icons-material/SendRounded';
import BoltRounded from '@mui/icons-material/BoltRounded';
import ThumbUpRounded from '@mui/icons-material/ThumbUpRounded';
import ThumbDownRounded from '@mui/icons-material/ThumbDownRounded';
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded';
import type { BetIdea, Person, Reply, Take } from '../domain/types';
import { fmtAgo, fmtCount } from '../domain/format';
import { SAMPLES, useAutofill } from './autofill';
import { ideaHeadline, tailShare } from '../domain/derive';
import { MentionText } from './mentionText';
import { useHasMentionLink } from './mentionLinks';
import { ShareButton } from './share';
import type { ShareTarget } from '../share/link';

// ---- avatars & headers --------------------------------------------------------

/**
 * A person's avatar. `followable` adds the corner badge: + when you don't follow them yet,
 * ✓ when you do (`followed`).
 */
export function PersonAvatar({ person, size = 44, followable = false, followed = false }: { person: Person; size?: number; followable?: boolean; followed?: boolean }) {
  const initials = person.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <Avatar
        src={person.avatarUrl}
        alt={person.avatarUrl ? person.name : undefined}
        sx={{
          width: size,
          height: size,
          bgcolor: person.hue,
          color: person.kind === 'engine' ? '#1A1F00' : '#fff',
          fontWeight: 800,
          fontSize: size * 0.36,
        }}
      >
        {person.kind === 'engine' ? <AutoAwesomeRounded sx={{ fontSize: size * 0.5 }} /> : initials}
      </Avatar>
      {followable && (
        <Box
          role="img"
          aria-label={followed ? `You follow ${person.name}` : `You don’t follow ${person.name}`}
          sx={{
            position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9,
            bgcolor: 'primary.main', color: '#fff', display: 'grid', placeItems: 'center',
            border: 2, borderColor: 'background.default',
          }}
        >
          {followed ? <CheckRounded sx={{ fontSize: 13 }} /> : <AddRounded sx={{ fontSize: 13 }} />}
        </Box>
      )}
    </Box>
  );
}

/** Name · @handle · time. With `onOpen`, the name and handle open the person's profile. */
export function Byline({ person, postedAt, now, extra, onOpen }: { person: Person; postedAt?: string; now: number; extra?: ReactNode; onOpen?: () => void }) {
  const who = (
    <>
      <Typography variant="body2" component="span" sx={{ fontWeight: 700 }}>{person.name}</Typography>
      {person.verified && <VerifiedRounded sx={{ fontSize: 16, color: 'primary.main' }} />}
      <Typography variant="body2" component="span" noWrap sx={{ color: 'text.secondary' }}>@{person.handle}</Typography>
    </>
  );
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', minWidth: 0, flexWrap: 'wrap' }}>
      {onOpen ? (
        <ButtonBase onClick={onOpen} aria-label={`${person.name}'s profile`} sx={{ gap: 0.5, borderRadius: 1, '&:hover .MuiTypography-root:first-of-type': { textDecoration: 'underline' } }}>{who}</ButtonBase>
      ) : who}
      {postedAt && <Typography variant="body2" component="span" noWrap sx={{ color: 'text.secondary' }}>· {fmtAgo(postedAt, now)}</Typography>}
      {extra}
    </Stack>
  );
}

/** Avatar column with a thread line running down to replies. */
export function Thread({ avatar, children, line = false, sx }: { avatar: ReactNode; children: ReactNode; line?: boolean; sx?: object }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ px: 2, ...sx }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        {avatar}
        {line && <Box sx={{ width: 2, flex: 1, bgcolor: 'divider', mt: 1, borderRadius: 1 }} />}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, pb: 2 }}>{children}</Box>
    </Stack>
  );
}

// ---- engagement --------------------------------------------------------------------

/** Comments · tailed · (`save`, a ♥) · share. */
/**
 * A bet post's footer: comments · like · share on the left, the tail / fade counts grouped on
 * the right (green thumbs-up, red thumbs-down, numbers only). Like the bet page's split, the
 * counts stay hidden (`revealed` false) until you've voted, or voting has closed.
 */
export function EngagementBar({ idea, onComments, save, share, revealed = true }: {
  idea: Pick<BetIdea, 'comments' | 'tails' | 'fades'>;
  onComments?: () => void;
  save?: ReactNode;
  /** What the share arrow sends (share/link.ts). None: no arrow (e.g. a bet still in review). */
  share?: ShareTarget | null;
  revealed?: boolean;
}) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 1.25, color: 'text.secondary' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <ButtonBase onClick={onComments} aria-label={`${idea.comments} comments`} sx={{ gap: 0.75, borderRadius: 1, px: 0.5, minHeight: 32 }}>
          <ChatBubbleRounded sx={{ fontSize: 18, color: 'text.disabled' }} />
          <Typography variant="caption" sx={{ fontWeight: 600 }}>{fmtCount(idea.comments)}</Typography>
        </ButtonBase>
        {save}
        {share && <ShareButton target={share} />}
      </Stack>
      {revealed ? (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Stack direction="row" spacing={0.5} aria-label={`${idea.tails} tails`} sx={{ alignItems: 'center' }}>
            <ThumbUpRounded sx={{ fontSize: 16, color: 'tail.main' }} />
            <Typography variant="caption" sx={{ fontWeight: 600 }}>{fmtCount(idea.tails)}</Typography>
          </Stack>
          <Stack direction="row" spacing={0.5} aria-label={`${idea.fades} fades`} sx={{ alignItems: 'center' }}>
            <ThumbDownRounded sx={{ fontSize: 16, color: 'fade.main' }} />
            <Typography variant="caption" sx={{ fontWeight: 600 }}>{fmtCount(idea.fades)}</Typography>
          </Stack>
        </Stack>
      ) : (
        <Stack direction="row" spacing={0.5} aria-label="Vote to see tails and fades" sx={{ alignItems: 'center', flexShrink: 0 }}>
          <Typography variant="caption" noWrap sx={{ fontWeight: 600, color: 'text.disabled', mr: 0.25 }}>Vote to see</Typography>
          <ThumbUpRounded sx={{ fontSize: 16, color: 'tail.main', opacity: 0.5 }} />
          <ThumbDownRounded sx={{ fontSize: 16, color: 'fade.main', opacity: 0.5 }} />
        </Stack>
      )}
    </Stack>
  );
}

/**
 * The poll. Before you vote: two buttons. After: the split, like Yes 56% / No 44%.
 */
/**
 * Tail / Fade. Before you vote: two buttons ("vote to see the split"). After you vote,
 * or once voting has `closed` (kickoff or graded — the database refuses votes then too):
 * the split, with "Voting closed at kickoff" and no buttons.
 */
export function TailFadeVote({ idea, onVote, closesLabel, closed = false }: { idea: BetIdea; onVote?: (v: 'tail' | 'fade') => void; closesLabel?: string; closed?: boolean }) {
  const total = idea.tails + idea.fades;
  const share = tailShare(idea);
  const rows = [
    { key: 'tail' as const, label: 'Tail', pct: share, color: 'tail.main', icon: <ThumbUpRounded sx={{ fontSize: 16 }} /> },
    { key: 'fade' as const, label: 'Fade', pct: total ? 1 - share : 0, color: 'fade.main', icon: <ThumbDownRounded sx={{ fontSize: 16 }} /> },
  ];

  if (!idea.myVote && !closed) {
    return (
      <Box sx={{ mt: 1.5 }}>
        <Stack direction="row" spacing={1}>
          {rows.map((r) => (
            <ButtonBase
              key={r.key}
              onClick={() => onVote?.(r.key)}
              sx={(t) => ({
                flex: 1, py: 1.1, borderRadius: 2, gap: 0.75, fontWeight: 700, fontSize: 14,
                bgcolor: alpha(r.key === 'tail' ? t.palette.tail.main : t.palette.fade.main, 0.1),
                color: r.color,
              })}
            >
              {r.icon}
              {r.label}
            </ButtonBase>
          ))}
        </Stack>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
          {fmtCount(total)} votes{closesLabel && ` · ${closesLabel}`} · vote to see the split
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ mt: 1.5 }}>
      <Stack spacing={0.75}>
        {rows.map((r) => {
          const mine = idea.myVote === r.key;
          return (
            <Stack key={r.key} direction="row" sx={{ alignItems: 'center', gap: 1.5 }}>
              <Box sx={{ position: 'relative', flex: 1, height: 40, borderRadius: 2, overflow: 'hidden' }}>
                <Box
                  sx={(t) => ({
                    position: 'absolute', inset: 0, width: `${Math.max(r.pct * 100, 8)}%`,
                    bgcolor: alpha(r.key === 'tail' ? t.palette.tail.main : t.palette.fade.main, mine ? 0.22 : 0.08),
                    borderRadius: 2,
                  })}
                />
                <Stack direction="row" spacing={0.75} sx={{ position: 'relative', alignItems: 'center', height: '100%', px: 1.5 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{r.label}</Typography>
                  {mine && <Typography variant="caption" sx={{ color: r.color, fontWeight: 700 }}>· You</Typography>}
                </Stack>
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, width: 40, textAlign: 'right' }}>
                {Math.round(r.pct * 100)}%
              </Typography>
            </Stack>
          );
        })}
      </Stack>
      {closed ? (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mt: 0.75, color: 'text.secondary' }}>
          <LockRounded aria-hidden sx={{ fontSize: 14 }} />
          <Typography variant="caption" component="div" sx={{ color: 'inherit' }}>
            {fmtCount(total)} votes · Voting closed at kickoff{idea.myVote ? '' : ' · you didn’t vote'}
          </Typography>
        </Stack>
      ) : (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
          {fmtCount(total)} votes{closesLabel && ` · ${closesLabel}`}
        </Typography>
      )}
    </Box>
  );
}

// ---- takes & replies ----------------------------------------------------------------

/** "🔥💰 9" — the stacked emoji summary under a post. */
export function ReactionSummary({ reactions }: { reactions: Record<string, number> }) {
  const entries = Object.entries(reactions).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, n]) => a + n, 0);
  if (!total) return null;
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      <Stack direction="row" sx={{ '& > * + *': { ml: '-6px' } }}>
        {entries.slice(0, 3).map(([e]) => (
          <Box key={e} sx={{ width: 22, height: 22, borderRadius: 11, bgcolor: 'background.subtle', border: 2, borderColor: 'background.default', display: 'grid', placeItems: 'center', fontSize: 12 }}>{e}</Box>
        ))}
      </Stack>
      <Typography variant="caption" sx={{ fontWeight: 700 }}>{total}</Typography>
    </Stack>
  );
}

/** The "Tailed Ravens +3.5 ↗" chip — like "Invested in …" on the reference. */
export function TakeChip({ action, idea, onClick }: { action?: 'tail' | 'fade'; idea: BetIdea; onClick?: () => void }) {
  const fade = action === 'fade';
  return (
    <ButtonBase
      onClick={onClick}
      sx={(t) => ({
        width: '100%', justifyContent: 'space-between', px: 1.75, py: 1.25, mt: 0.5, borderRadius: 2.5, gap: 1,
        bgcolor: alpha(fade ? t.palette.fade.main : t.palette.primary.main, 0.08),
        color: fade ? 'fade.main' : 'primary.main',
      })}
    >
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'left' }} noWrap>
        {action === 'tail' ? 'Tailed ' : action === 'fade' ? 'Faded ' : 'On '}<b>{ideaHeadline(idea)}</b>
      </Typography>
      <TrendingUpRounded fontSize="small" />
    </ButtonBase>
  );
}

/** Comment · reactions · share, under any post. */
export function PostActions({ replies, reactions, onComments }: { replies: number; reactions?: Record<string, number>; onComments?: () => void }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 1.25, color: 'text.secondary' }}>
      <ButtonBase onClick={onComments} aria-label="Comments" sx={{ gap: 0.75, borderRadius: 1, px: 0.5, py: 0.25 }}>
        <ChatBubbleRounded sx={{ fontSize: 18, color: 'text.disabled' }} />
        <Typography variant="caption" sx={{ fontWeight: 600 }}>{replies}</Typography>
      </ButtonBase>
      {reactions && Object.keys(reactions).length ? <ReactionSummary reactions={reactions} /> : <FavoriteBorderRounded sx={{ fontSize: 18, color: 'text.disabled' }} />}
      <ReplyRounded sx={{ fontSize: 22, transform: 'scaleX(-1)', color: 'text.secondary' }} />
    </Stack>
  );
}

/**
 * A user's take on a bet, as a post in the feed or in "The conversation". Tapping the text opens
 * the thread; @mentions are highlighted, and a handicapper's @handle opens their profile (then
 * the text isn't one big button, so the link isn't nested in it; Comments still opens the thread).
 */
export function TakeCard({ take, author, idea, replies, now, onOpenThread, onOpenIdea }: {
  take: Take; author: Person; idea: BetIdea; replies: number; now: number; onOpenThread?: () => void; onOpenIdea?: () => void;
}) {
  const linked = useHasMentionLink(take.text);
  return (
    <Thread avatar={<PersonAvatar person={author} size={40} />}>
      <Byline person={author} postedAt={take.postedAt} now={now} />
      {take.private && (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary', mb: 0.25 }}>
          <LockRounded sx={{ fontSize: 13 }} />
          <Typography variant="caption">Only you can see this</Typography>
        </Stack>
      )}
      <TakeChip action={take.action} idea={idea} onClick={onOpenIdea} />
      {take.text && (linked ? (
        <Box onClick={onOpenThread} sx={{ mt: 1, cursor: onOpenThread ? 'pointer' : undefined }}>
          <Typography variant="body1"><MentionText text={take.text} /></Typography>
        </Box>
      ) : (
        <ButtonBase onClick={onOpenThread} sx={{ display: 'block', textAlign: 'left', mt: 1, width: '100%' }}>
          <Typography variant="body1"><MentionText text={take.text} /></Typography>
        </ButtonBase>
      ))}
      <PostActions replies={replies} reactions={take.reactions} onComments={onOpenThread} />
    </Thread>
  );
}

export function ReplyRow({ reply, author, now, line, onReply }: { reply: Reply; author: Person; now: number; line?: boolean; onReply?: () => void }) {
  return (
    <Thread avatar={<PersonAvatar person={author} size={40} />} line={line}>
      <Byline person={author} postedAt={reply.postedAt} now={now} />
      <Typography variant="body1" sx={{ mt: 0.25 }}><MentionText text={reply.text} /></Typography>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 1 }}>
        <ButtonBase onClick={onReply} sx={{ color: 'text.secondary', fontWeight: 700, fontSize: 13, px: 0.25 }}>Reply</ButtonBase>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <ReactionSummary reactions={reply.reactions} />
          <ReplyRounded sx={{ fontSize: 20, transform: 'scaleX(-1)', color: 'text.secondary' }} />
        </Stack>
      </Stack>
    </Thread>
  );
}

export function ViewAll({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <Thread avatar={<Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: (t) => alpha(t.palette.primary.main, 0.1), display: 'grid', placeItems: 'center', color: 'primary.main' }}><ChatBubbleRounded sx={{ fontSize: 18 }} /></Box>}>
      <ButtonBase onClick={onClick} sx={{ height: 36, color: 'primary.main', fontWeight: 700, fontSize: 15 }}>{label}</ButtonBase>
    </Thread>
  );
}

const REACTIONS = ['🔥', '🔒', '💰', '🧠', '😬', '🫡', '👎', '🤡'];

export function ReactionBar({ onReact }: { onReact?: (r: string) => void }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', px: 2, py: 1, borderTop: 1, borderColor: 'divider' }}>
      {REACTIONS.map((r) => (
        <ButtonBase key={r} onClick={() => onReact?.(r)} sx={{ fontSize: 24, borderRadius: 2, p: 0.25 }}>{r}</ButtonBase>
      ))}
    </Stack>
  );
}

/** The "@partial" being typed at the end of the text, without the @; null when not mentioning. */
export function mentionQuery(text: string): string | null {
  const m = /(?:^|\s)@([\w.]*)$/.exec(text);
  return m ? m[1] : null;
}

/** People whose name or @handle matches what's typed after @: handle/name prefixes first, at most `limit`. */
export function mentionMatches(people: Person[], query: string, limit = 5): Person[] {
  const q = query.toLowerCase();
  const seen = new Set<string>();
  const unique = people.filter((p) => p.kind !== 'engine' && !seen.has(p.id) && !!seen.add(p.id));
  const score = (p: Person) => {
    const h = p.handle.toLowerCase();
    const n = p.name.toLowerCase();
    if (!q) return 1;
    if (h.startsWith(q) || n.split(/\s+/).some((w) => w.startsWith(q))) return 2;
    return h.includes(q) || n.includes(q) ? 1 : 0;
  };
  return unique
    .map((p) => [p, score(p)] as const)
    .filter(([, sc]) => sc > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([p]) => p);
}

/** Swap the trailing "@partial" for "@handle " (the mention the person picked). */
export const insertMention = (text: string, handle: string) => text.replace(/@([\w.]*)$/, `@${handle} `);

/** Add an "@" to start a mention, with a space first when the text doesn't end in one. */
export const startMention = (text: string) => (text && !/\s$/.test(text) ? `${text} @` : `${text}@`);

/**
 * The comment box. @ starts a mention: typing "@" (or tapping the @ button) lists the people
 * in this conversation (`mentionables`), filtered as you type; tapping one inserts their @handle.
 * Typing turns the send button blue. Enter sends (or picks the top match while mentioning).
 * The field is 16px so iPhone Safari doesn't zoom the page when it's tapped.
 */
export function Composer({ placeholder = 'Add a comment…', onSubmit, autoFocus, prefill, sample = SAMPLES.comment, inputRef, mentionables = [] }: {
  placeholder?: string; onSubmit?: (text: string) => void; autoFocus?: boolean; prefill?: string;
  /** Lets a screen focus the box (e.g. tapping a comment count). */
  inputRef?: Ref<HTMLInputElement>;
  /** What autofill puts in when the field is tapped (prototype only). */
  sample?: string;
  /** Who you can @mention here: the handicapper and everyone in the conversation (not you). */
  mentionables?: Person[];
}) {
  const [text, setText] = useState(prefill ?? '');
  const own = useRef<HTMLInputElement | null>(null);
  const setRefs = (el: HTMLInputElement | null) => {
    own.current = el;
    if (typeof inputRef === 'function') inputRef(el);
    else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
  };
  const fill = useAutofill();
  const has = !!text.trim();
  const query = mentionQuery(text);
  const matches = query === null ? [] : mentionMatches(mentionables, query);
  const send = () => {
    if (!has) return;
    onSubmit?.(text.trim());
    setText('');
  };
  const pick = (p: Person) => {
    setText((v) => insertMention(v, p.handle));
    own.current?.focus();
  };
  const round = (t: Theme) => ({ width: 36, height: 36, borderRadius: 18, flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: alpha(t.palette.primary.main, 0.1), color: 'primary.main', fontWeight: 800, fontSize: 16 });
  return (
    <Box sx={{ flexShrink: 0 }}>
      {matches.length > 0 && (
        <Box role="listbox" aria-label="Mention someone in this conversation" sx={{ mx: 2, mb: 0.75, py: 0.5, borderRadius: 3, border: 1, borderColor: 'divider', bgcolor: 'background.paper', boxShadow: '0 6px 24px rgba(15,20,40,.08)' }}>
          {matches.map((p) => (
            <ButtonBase
              key={p.id}
              role="option"
              aria-selected={false}
              // Keep the keyboard up: pick on press, before the field loses focus.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              sx={{ width: '100%', justifyContent: 'flex-start', gap: 1.25, px: 1.5, py: 0.75, textAlign: 'left' }}
            >
              <PersonAvatar person={p} size={32} />
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>{p.name}</Typography>
                  {p.verified && <VerifiedRounded sx={{ fontSize: 14, color: 'primary.main' }} />}
                </Stack>
                <Typography variant="caption" noWrap sx={{ color: 'text.secondary', display: 'block' }}>@{p.handle}</Typography>
              </Box>
            </ButtonBase>
          ))}
        </Box>
      )}
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', px: 2, pb: 'calc(20px + env(safe-area-inset-bottom))', pt: 0.5 }}>
        <ButtonBase
          aria-label="Mention someone"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setText((v) => (mentionQuery(v) !== null ? v : startMention(v)));
            // Focus after the "@" is in, so the prototype's autofill sees a non-empty field.
            requestAnimationFrame(() => own.current?.focus());
          }}
          sx={round}
        >
          @
        </ButtonBase>
        <InputBase
          placeholder={placeholder}
          value={text}
          autoFocus={autoFocus}
          inputRef={setRefs}
          onChange={(e) => setText(e.target.value)}
          onFocus={fill(text, setText, sample)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            if (matches.length) {
              e.preventDefault();
              pick(matches[0]);
            } else send();
          }}
          inputProps={{ 'aria-label': placeholder, autoCapitalize: 'sentences' }}
          sx={{ flex: 1, minWidth: 0, px: 1.75, py: 0.75, borderRadius: 99, border: 1, borderColor: 'divider', fontSize: 16, '& input': { textOverflow: 'ellipsis' }, '& input::placeholder': { fontSize: 15 } }}
        />
        <ButtonBase
          aria-label="Send"
          onClick={send}
          disabled={!has}
          sx={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, bgcolor: has ? 'primary.main' : 'transparent', color: has ? '#fff' : 'text.disabled', transition: 'background-color .15s' }}
        >
          <SendRounded sx={{ fontSize: 18 }} />
        </ButtonBase>
      </Stack>
    </Box>
  );
}

export function ViewAllButton({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(t) => ({ mx: 2, my: 2, width: 'calc(100% - 32px)', justifyContent: 'flex-start', gap: 1.5, p: 1.25, borderRadius: 3, bgcolor: alpha(t.palette.primary.main, 0.08), color: 'primary.main', fontWeight: 700, fontSize: 15 })}
    >
      <Box sx={(t) => ({ width: 36, height: 36, borderRadius: 18, display: 'grid', placeItems: 'center', bgcolor: alpha(t.palette.primary.main, 0.14) })}>
        <BoltRounded />
      </Box>
      {label}
    </ButtonBase>
  );
}
