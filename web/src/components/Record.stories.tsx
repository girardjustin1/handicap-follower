import type { Meta, StoryObj } from '@storybook/react-vite';
import { RecordCharts } from './record';
import { recordBreakdown } from '../domain/derive';
import { sampleRecord } from '../fixtures/records';
import { componentMeta, pad } from './componentMeta';

/**
 * The record chart from `record.tsx`, on its own. SAMPLE results (fixtures/records.ts), run
 * through the same recordBreakdown() the app uses. On a profile it sits on the Insights tab:
 * see Screens › Cappers › Profile.
 */
export default { title: 'Components/Record chart', ...componentMeta } satisfies Meta;
type Story = StoryObj;

const CAPPER = 'codybrown';
const data = recordBreakdown(sampleRecord(CAPPER), CAPPER);

/** Nothing picked: every league and every bet type. Parlay has 9 graded bets, so it is faded and marked "small sample". */
export const Whole: Story = { name: 'By league and by bet type', render: () => pad(<RecordCharts data={data} />) };

/** A league picked: its row is highlighted, the other leagues fade, and "By bet type" recounts for NFL alone. */
export const LeaguePicked: Story = { name: 'A league picked (NFL)', render: () => pad(<RecordCharts data={data} initialPick={{ dim: 'league', key: 'NFL' }} />) };

/** A bet type picked: "By league" recounts for player props alone. */
export const TypePicked: Story = { name: 'A bet type picked (Player prop)', render: () => pad(<RecordCharts data={data} initialPick={{ dim: 'type', key: 'player_prop' }} />) };
