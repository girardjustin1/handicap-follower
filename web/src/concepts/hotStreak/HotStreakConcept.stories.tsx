import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { HotStreakConcept, type StreakStyle } from './HotStreakConcept';
import { FlameAvatar, StreakCard, StreakStream, conceptStreakOf } from './hotStreakParts';
import { handicappers } from '../../fixtures';
import { streakIdeas } from '../../fixtures/streaks';
import { screenMeta } from '../../screens/storyData';

export default {
  title: 'Explorations/Hot streak (Oct 20)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 20: how to show a hot streak on the Cappers list. A, B and C were added first (commit 212e985), D a few minutes later (216152c). ' +
          'D shipped in 0.27.0 on the Cappers list; the commit that shipped it (6e44a89) says “The A-C explorations and the profile versions are removed; profiles are unchanged.” ' +
          'It also narrowed the rule: these designs count a capper as hot on 3+ straight wins or 7+ of the last 10, and what shipped keeps only the run ' +
          '(“a good last 10 without a current run isn’t a streak”), so Femi is hot here and not in the app. What shipped is Screens/Cappers/Cappers › Streaks. ' +
          'SAMPLE streaks (fixtures/streaks.ts): Nick W5 · 8-2, Femi 7-3, Cody W4, All In cold (L4), Ken nothing graded, Cowherd neither. ' +
          'The four “alone” stories show the profile pieces by themselves: the originals drew them inside the Profile screen through a prop that no longer exists.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const streaks = (streakStyle: StreakStyle): Story => ({
  render: () => <HotStreakConcept handicappers={handicappers} ideas={streakIdeas} following={['kostos', 'abebefe', 'allin', 'codybrown']} streakStyle={streakStyle} onToggleFollow={fn()} onOpen={fn()} />,
});
/** A flame badge beside the name (🔥 W5), and the last-10 record in the stats line. Did not ship. */
export const AFlameBadge: Story = { ...streaks('badge'), name: 'A · Flame badge + last 10' };
/** The badge, and a strip of the last 10 results under the stats line. Did not ship. */
export const BFormStrip: Story = { ...streaks('strip'), name: 'B · Last-10 form strip' };
/** The badge, and a row of the hot cappers above the list. Did not ship. */
export const CHotRightNow: Story = { ...streaks('hot'), name: 'C · “Hot right now” row' };
/** 🔥 on the avatar's corner and a streak stream under each row. Shipped in 0.27.0, with the flame for a current run only. */
export const DAvatarStream: Story = { ...streaks('stream'), name: 'D · 🔥 on the avatar + streak stream (shipped)' };

// ---- The profile versions, as pieces ----------------------------------------------------------
// The originals put these on the Profile screen (a `streakCard` prop, removed in 6e44a89). The
// pieces are the same components; the profile around them is not drawn.
const capper = (id: string) => handicappers.find((h) => h.id === id)!;
const alone = (note: string, body: ReactNode): Story => ({
  render: () => (
    <Box sx={{ px: 2.5, pt: 3 }}>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 2 }}>{note}</Typography>
      {body}
    </Box>
  ),
});
const card = (id: string) => <StreakCard s={conceptStreakOf(streakIdeas, id)} name={capper(id).name.split(' ')[0]} />;
const stream = (id: string) => (
  <>
    <Box sx={{ mb: 3 }}><FlameAvatar person={capper(id)} size={84} hot={conceptStreakOf(streakIdeas, id).hot} /></Box>
    <StreakStream s={conceptStreakOf(streakIdeas, id)} size="lg" />
  </>
);
const C_NOTE = 'Option C on a profile: this card sat at the top of the Insights tab. Shown alone.';
const D_NOTE = 'Option D on a profile: 🔥 on the header avatar, and the streak stream at the top of the Insights tab. Shown alone.';
export const CProfileCardHot: Story = { ...alone(C_NOTE, card('kostos')), name: 'C · Profile streak card, alone · hot (Nick W5, 8-2)' };
export const CProfileCardCold: Story = { ...alone(C_NOTE, card('allin')), name: 'C · Profile streak card, alone · cold (All In L4)' };
export const DProfilePiecesHot: Story = { ...alone(D_NOTE, stream('kostos')), name: 'D · Profile avatar + stream, alone · hot (Nick)' };
export const DProfilePiecesCold: Story = { ...alone(D_NOTE, stream('allin')), name: 'D · Profile avatar + stream, alone · cold (All In)' };
