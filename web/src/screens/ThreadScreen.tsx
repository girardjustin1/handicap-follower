import { useEffect, useRef } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ShareIcon } from '../components/shareIcon';
import YouTube from '@mui/icons-material/YouTube';
import type { BetIdea, Episode, Handicapper, Moment, Person, Reply, Take } from '../domain/types';
import { shortName } from '../domain/format';
import { ProfileTopBar, Screen } from '../components/chrome';
import { BetIdeaCard, DiscordPostedIn, TimestampLink, XPostLink } from '../components/bet';
import { Byline, Composer, PersonAvatar, ReactionBar, ReactionSummary, ReplyRow, TakeChip } from '../components/social';
import { CapperLink } from '../components/capperLink';
import { MentionText } from '../components/mentionText';

/** What the thread is about. */
export type ThreadRoot =
  | { kind: 'take'; take: Take; author: Person; idea: BetIdea }
  | { kind: 'moment'; moment: Moment; author: Handicapper; ideas: BetIdea[]; episode?: Episode; videoAt?: (t: number) => string };

interface Props {
  root: ThreadRoot;
  replies: Reply[];
  people: Person[];
  /** You — left out of the @mention list. */
  viewerId?: string;
  now: number;
  /** Reactions on the root post. */
  reactions: Record<string, number>;
  onBack?: () => void;
  onReply?: (text: string) => void;
  onReact?: (emoji: string) => void;
  onOpenIdea?: (i: BetIdea) => void;
  /** A capper's post: their avatar and name open their profile. */
  onOpenCapper?: (id: string) => void;
}

const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) +
  ' • ' +
  new Date(iso).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', timeZone: 'America/New_York' });

/** The "Comments" screen from the reference: one post, its reactions, and the conversation under it. */
export function ThreadScreen({ root, replies, people, viewerId, now, reactions, onBack, onReply, onReact, onOpenIdea, onOpenCapper }: Props) {
  const openAuthor = onOpenCapper && root.author.kind === 'handicapper' ? () => onOpenCapper(root.author.id) : undefined;
  const person = (id: string) => people.find((p) => p.id === id)!;
  const endRef = useRef<HTMLDivElement>(null);
  const count = replies.length;

  // Keep the newest reply in view, like a chat.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  // @mentions: whoever started this thread, the bet's handicapper, and everyone who replied (not you).
  const byId = (id: string) => people.find((p) => p.id === id);
  const mentionables = [
    root.author,
    ...(root.kind === 'take' ? [byId(root.idea.guestId ?? root.idea.handicapperId)] : []),
    ...replies.map((r) => byId(r.authorId)),
  ].filter((p): p is Person => !!p && p.id !== viewerId);
  const postedAt = root.kind === 'take' ? root.take.postedAt : root.moment.postedAt;
  const text = root.kind === 'take' ? root.take.text : root.moment.text;

  return (
    <Screen
      top={<ProfileTopBar subtitle="Comments" onBack={onBack} />}
      nav={
        <Box sx={{ flexShrink: 0, bgcolor: 'background.default' }}>
          <ReactionBar onReact={onReact} />
          <Composer placeholder="Add a comment…" onSubmit={onReply} autoFocus mentionables={mentionables} />
        </Box>
      }
    >
      <Box sx={{ px: 2, pt: 1, pb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          <CapperLink name={root.author.name} onOpen={openAuthor}><PersonAvatar person={root.author} size={44} /></CapperLink>
          <Box sx={{ minWidth: 0 }}>
            <Byline person={root.author} now={now} onOpen={openAuthor} />
            {root.kind === 'moment' && root.moment.source.kind === 'x' && <XPostLink url={root.moment.source.url} />}
            {root.kind === 'moment' && root.moment.source.kind === 'discord' && <DiscordPostedIn channel={root.moment.source.channel} />}
            {root.kind === 'moment' && root.moment.source.kind === 'youtube' && (
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <YouTube sx={{ fontSize: 15, color: '#FF0033' }} />
                <Typography variant="caption" color="text.secondary" noWrap>{root.episode?.title}</Typography>
                {root.moment.source.kind === 'youtube' && root.videoAt && (
                  <TimestampLink t={root.moment.source.t} href={root.videoAt(root.moment.source.t)} />
                )}
              </Stack>
            )}
          </Box>
        </Stack>

        {root.kind === 'take' && <Box sx={{ mt: 1.5 }}><TakeChip action={root.take.action} idea={root.idea} onClick={() => onOpenIdea?.(root.idea)} /></Box>}
        {text && <Typography variant="body1" sx={{ mt: 1.5, fontSize: 17 }}>{root.kind === 'take' ? <MentionText text={text} /> : text}</Typography>}
        {root.kind === 'moment' && root.ideas.map((i) => <BetIdeaCard key={i.id} idea={i} now={now} capper={shortName(root.author.name)} moment={root.moment} onOpen={() => onOpenIdea?.(i)} />)}

        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 2 }}>
          <Typography variant="caption" color="text.secondary">{stamp(postedAt)}</Typography>
          <ShareIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
        </Stack>
      </Box>

      {Object.keys(reactions).length > 0 && (
        <Box sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
          <ReactionSummary reactions={reactions} />
        </Box>
      )}

      <Box sx={{ pt: 2 }}>
        {count === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 3 }}>
            No comments yet. Start the conversation.
          </Typography>
        ) : (
          replies.map((r, i) => <ReplyRow key={r.id} reply={r} author={person(r.authorId)} now={now} line={i < count - 1} />)
        )}
        <div ref={endRef} />
      </Box>
    </Screen>
  );
}
