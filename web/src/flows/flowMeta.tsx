/**
 * Shared meta for Flows/* story files. A flow is one user journey told as
 * numbered steps, each step a story that reuses an existing screen story
 * (same component, same fixtures). Nothing here is a new screen; the clickable
 * version of every flow is the Prototype section.
 *
 *   export default { title: 'Flows/Log in', ...flowMeta('Who it is for…', ['Welcome', 'Log in', …]), tags: ['autodocs'] } satisfies Meta;
 *
 * (`tags` stays literal in each file: Storybook's indexer can't see through the spread.)
 *
 * The step list must match the step story names ("1 · Welcome", …) in order —
 * src/prototype/sync.test.ts checks it.
 */
import type { Meta } from '@storybook/react-vite';
import { screenMeta } from '../screens/storyData';

export function flowMeta(summary: string, steps: string[]) {
  const list = steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return {
    ...screenMeta,
    parameters: {
      ...screenMeta.parameters,
      docs: {
        description: {
          component: `${summary}\n\n${list}\n\nEach step is a screen story reused as-is. To click through it for real, open the matching Prototype story.`,
        },
      },
    },
  } satisfies Omit<Meta, 'title'>;
}
