import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { OG_HEIGHT, OG_WIDTH, OgCard } from './OgCard';
import { cardView, imageAlt, shareDescription, shareTitle, type ShareCardData } from './card';
import codyAvatar from '../assets/cappers/codybrown.jpg';
import kostosAvatar from '../assets/cappers/kostos.jpg';
import kenAvatar from '../assets/cappers/kenbarkley.jpg';
import cowherdAvatar from '../assets/cappers/cowherd.jpg';
import { CapperOgCard } from './CapperOgCard';
import { capperCardView, capperFromProfile, capperImageAlt, capperShareDescription, capperShareTitle, type CapperCardData } from './capper';
import { handicappers } from '../fixtures';
import { sampleRecord } from '../fixtures/records';

/**
 * The link-preview images a shared bet (/api/og/idea/<id>) and a shared profile
 * (/api/og/capper/<slug>) get, 1200×630 PNGs, rendered here as the same layouts in the browser. The PNG uses bundled Inter and the photo from
 * /og/cappers/<slug>.jpg; here the photos come from src/assets. Below each card: the title,
 * description and alt text the share page sends.
 */
export default { title: 'Components/Share card', parameters: { layout: 'fullscreen' } } satisfies Meta;
type Story = StoryObj;

const cody = { slug: 'codybrown', name: 'Cody Brown', handle: 'CodyBrownBets', hue: '#003A70', verified: true };
const nick = { slug: 'kostos', name: 'Nick Kostos', handle: 'TheKostos', hue: '#2F4BFF', verified: true };
const ken = { slug: 'kenbarkley', name: 'Ken Barkley', handle: 'LockyLockerson', hue: '#1F6F5C', verified: true };
const game = (awayAbbr: string, homeAbbr: string, startsAt: string, away = awayAbbr, home = homeAbbr) => ({ sport: 'NFL' as const, away, home, awayAbbr, homeAbbr, startsAt });
const leg = (selection: string, g: ReturnType<typeof game>, result: ShareCardData['result'] = 'pending', statedLine: number | null = null) => ({ ...g, selection, statedLine, result });

const lvNe = game('LV', 'NE', '2026-10-11T17:00:00Z', 'Las Vegas Raiders', 'New England Patriots');
const phiJax = game('PHI', 'JAX', '2026-10-11T13:30:00Z');

const single: ShareCardData = {
  id: 'cbbcab2c-8c5e-47b4-b116-6481ca8b00f2', who: cody, attribution: 'own', guestName: null, betType: 'player_prop', teaserPoints: null,
  statedPrice: 115, result: 'pending', legs: [leg('Brock Bowers Most Receiving Yards (game leader)', lvNe)],
  lines: [{ book: 'fanduel', line: null, price: 120 }, { book: 'draftkings', line: null, price: 110 }],
};

const parlay: ShareCardData = {
  id: '8bdfff45-df7b-44ec-a6a9-a5e254b1e340', who: cody, attribution: 'own', guestName: null, betType: 'parlay', teaserPoints: null,
  statedPrice: 1450, result: 'pending', lines: [],
  legs: [
    leg('Bhayshul Tuten Over 49.5 Rushing Yards (50+)', phiJax, 'won', 49.5),
    leg('Jalen Hurts Over 24.5 Rushing Yards (25+)', phiJax, 'lost', 24.5),
    leg('Saints +3', game('NO', 'ATL', '2026-10-11T17:00:00Z')),
    leg('Commanders ML', game('WAS', 'CHI', '2026-10-11T20:25:00Z')),
    leg('Under 51', game('KC', 'BUF', '2026-10-12T00:20:00Z')),
    leg('Kenneth Walker III To Score 2+ Touchdowns', game('SEA', 'LAR', '2026-10-12T00:20:00Z')),
  ],
};

const graded: ShareCardData = {
  id: '6c4ad2f2-bfed-4e39-afbf-bee927c7e327', who: nick, attribution: 'own', guestName: null, betType: 'spread', teaserPoints: null,
  statedPrice: -110, result: 'won', legs: [leg('Ravens +3.5', game('BAL', 'KC', '2026-10-05T17:00:00Z'), 'won', 3.5)],
  lines: [{ book: 'draftkings', line: 3.5, price: -110 }, { book: 'betmgm', line: 3, price: -105 }],
};

const longText: ShareCardData = {
  id: '1e103cfa-24e6-4f79-aeed-e77cb9caad4f', who: ken, host: nick, attribution: 'guest', guestName: 'Ken Barkley', betType: 'player_prop', teaserPoints: null,
  statedPrice: null, result: 'lost',
  legs: [leg('Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half, plus an Anytime Touchdown in the Second Half', game('DET', 'GB', '2026-10-11T20:25:00Z', 'Detroit Lions', 'Green Bay Packers'))],
  lines: [{ book: 'caesars', line: null, price: 450 }],
};

const PHOTOS: Record<string, string> = { codybrown: codyAvatar, kostos: kostosAvatar, kenbarkley: kenAvatar };

/** The card at full size (scrolls sideways on a narrow canvas), with what the share page says. */
function Preview({ card, scale = 0.6 }: { card: ShareCardData; scale?: number }) {
  return (
    <Stack spacing={1.5} sx={{ p: 3 }}>
      <Box sx={{ width: OG_WIDTH * scale, height: OG_HEIGHT * scale, overflow: 'hidden', borderRadius: 2, boxShadow: 3 }}>
        <Box role="img" aria-label={imageAlt(card)} sx={{ width: OG_WIDTH, height: OG_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <OgCard view={cardView(card)} photoSrc={PHOTOS[card.who.slug]} />
        </Box>
      </Box>
      <Box sx={{ maxWidth: OG_WIDTH * scale }}>
        <Typography variant="subtitle2">{shareTitle(card)}</Typography>
        <Typography variant="body2" color="text.secondary">{shareDescription(card)}</Typography>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>Alt: {imageAlt(card)}</Typography>
      </Box>
    </Stack>
  );
}

export const Single: Story = { name: 'Single bet', render: () => <Preview card={single} /> };
export const Parlay: Story = { name: 'Parlay (6 legs: 4 shown + 2 more)', render: () => <Preview card={parlay} /> };
export const Graded: Story = { name: 'Graded (WON)', render: () => <Preview card={graded} /> };
export const LongText: Story = { name: 'Long text · guest pick · LOST', render: () => <Preview card={longText} /> };
export const NoPhoto: Story = { name: 'No photo (initials)', render: () => <Stack sx={{ p: 3 }}><Box sx={{ width: OG_WIDTH }}><OgCard view={cardView({ ...single, who: { ...cody, slug: 'newcapper', name: 'New Capper' } })} /></Box></Stack> };
export const FullSize: Story = { name: 'Full size (1200×630)', render: () => <Preview card={single} scale={1} /> };

// ---- profiles (/api/og/capper/<slug>) ----------------------------------------------

const capper = (id: string) => handicappers.find((x) => x.id === id)!;
// Colin Cowherd as the database has him today: 5 calls, none graded yet.
const cowherdCard: CapperCardData = { ...capperFromProfile(capper('cowherd'), []), calls: 5 };
// Cody with the SAMPLE graded record (46-45-1, invented).
const codyCard = capperFromProfile(capper('codybrown'), sampleRecord('codybrown'));
const kenCard = capperFromProfile(capper('kenbarkley'), []);
const CAPPER_PHOTOS: Record<string, string> = { cowherd: cowherdAvatar, codybrown: codyAvatar, kenbarkley: kenAvatar };

function CapperPreview({ card, photo = true, scale = 0.6 }: { card: CapperCardData; photo?: boolean; scale?: number }) {
  return (
    <Stack spacing={1.5} sx={{ p: 3 }}>
      <Box sx={{ width: OG_WIDTH * scale, height: OG_HEIGHT * scale, overflow: 'hidden', borderRadius: 2, boxShadow: 3 }}>
        <Box role="img" aria-label={capperImageAlt(card)} sx={{ width: OG_WIDTH, height: OG_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <CapperOgCard view={capperCardView(card)} photoSrc={photo ? CAPPER_PHOTOS[card.slug] : undefined} />
        </Box>
      </Box>
      <Box sx={{ maxWidth: OG_WIDTH * scale }}>
        <Typography variant="subtitle2">{capperShareTitle(card)}</Typography>
        <Typography variant="body2" color="text.secondary">{capperShareDescription(card)}</Typography>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>Alt: {capperImageAlt(card)}</Typography>
      </Box>
    </Stack>
  );
}

export const Profile: Story = { name: 'Profile · Colin Cowherd (5 calls, none graded yet)', render: () => <CapperPreview card={cowherdCard} /> };
export const ProfileGraded: Story = { name: 'Profile · graded record (sample 46-45-1)', render: () => <CapperPreview card={codyCard} /> };
export const ProfileNoPhoto: Story = { name: 'Profile · no photo, no calls (initials)', render: () => <CapperPreview card={kenCard} photo={false} /> };
export const ProfileFullSize: Story = { name: 'Profile · full size (1200×630)', render: () => <CapperPreview card={codyCard} scale={1} /> };
