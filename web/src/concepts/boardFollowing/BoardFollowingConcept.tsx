/**
 * Concept (owner, 2026-10-31): on the Board, switch between the games your followed cappers bet
 * and the games everyone bet. Three designs for the switch. They drove the real BoardScreen through
 * props it had then; it is now the Oct 31 copy in ../boardShared.
 *
 *   segmented  a second toggle row: Following · N | Everyone · N
 *   chip       one "Following" chip (like the Cappers list); off = everyone
 *   grouped    everyone by default, your cappers first under each game, the rest under
 *              "Not following" with + Follow; a switch narrows to the people you follow
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import StarRounded from '@mui/icons-material/StarRounded';
import { ConceptBoardScreen as BoardScreen } from '../boardShared/ConceptBoardScreen';
import { Segmented } from '../../components/chrome';
import { Chip } from '../../components/capperControls';
import { gamesOf } from '../../domain/derive';
import type { BetIdea, Handicapper } from '../../domain/types';

export type Design = 'segmented' | 'chip' | 'grouped';
type Audience = 'following' | 'everyone';

const ownerOf = (i: BetIdea) => (i.attribution === 'guest' && i.guestId ? i.guestId : i.handicapperId);

export function BoardFollowingConcept({ design, ideas, handicappers, following, now, initialAudience }: {
  design: Design; ideas: BetIdea[]; handicappers: Handicapper[]; following: string[]; now: number; initialAudience?: Audience;
}) {
  const [audience, setAudience] = useState<Audience>(initialAudience ?? (design === 'grouped' ? 'everyone' : 'following'));
  const [follows, setFollows] = useState(following);
  const mine = ideas.filter((i) => follows.includes(ownerOf(i)));
  const shown = audience === 'following' ? mine : ideas;
  const games = (list: BetIdea[]) => gamesOf(list).size;
  const cappers = new Set(ideas.map(ownerOf)).size;

  const toolbar =
    design === 'segmented' ? (
      <Box sx={{ pb: 0.5 }}>
        <Segmented<Audience> label="Whose bets" value={audience} onChange={setAudience}
          options={[{ key: 'following', label: `Following · ${games(mine)}` }, { key: 'everyone', label: `Everyone · ${games(ideas)}` }]} />
      </Box>
    ) : design === 'chip' ? (
      <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1, alignItems: 'center' }}>
        <Chip on={audience === 'following'} onClick={() => setAudience(audience === 'following' ? 'everyone' : 'following')} icon={<StarRounded sx={{ fontSize: 18 }} />}>Following</Chip>
        <Typography variant="caption" color="text.secondary">
          {audience === 'following' ? `${follows.length} cappers you follow · tap to see all ${cappers}` : `All ${cappers} cappers · tap for just yours`}
        </Typography>
      </Stack>
    ) : (
      <Stack direction="row" sx={{ px: 2, pb: 1, alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>Only people I follow</Typography>
          <Typography variant="caption" color="text.secondary">
            {audience === 'following' ? `${games(mine)} games from ${follows.length} cappers` : `${games(ideas)} games from all ${cappers} cappers · yours first`}
          </Typography>
        </Box>
        <Switch checked={audience === 'following'} onChange={(e) => setAudience(e.target.checked ? 'following' : 'everyone')} slotProps={{ input: { 'aria-label': 'Only people I follow' } }} />
      </Stack>
    );

  return (
    <BoardScreen
      ideas={shown}
      handicappers={handicappers}
      now={now}
      initialStatus="upcoming"
      toolbar={toolbar}
      followedIds={audience === 'everyone' ? follows : undefined}
      groupUnfollowed={design === 'grouped' && audience === 'everyone'}
      onFollow={(h) => setFollows((f) => (f.includes(h.id) ? f : [...f, h.id]))}
      onOpenIdea={() => {}}
    />
  );
}
