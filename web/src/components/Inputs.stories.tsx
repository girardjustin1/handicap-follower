import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Composer } from './social';
import { AutofillContext, SAMPLES } from './autofill';
import { handicappers, users } from '../fixtures';
import { Label, componentMeta } from './componentMeta';

/**
 * Inputs: the comment composer (`social.tsx`) and the prototype's autofill
 * (`autofill.tsx`), which fills an empty field with a sample value on tap.
 */
export default { title: 'Components/Inputs', ...componentMeta } satisfies Meta;
type Story = StoryObj;

export const ComposerStates: Story = {
  name: 'Composer · empty and typed',
  render: () => (
    <>
      <Label first>Empty: @ mentions someone in the conversation</Label>
      <Composer onSubmit={fn()} />
      <Label>Typed: send turns blue, Enter sends</Label>
      <Composer prefill="Hook won’t matter if Atlanta wins by a touchdown." onSubmit={fn()} />
      <Label>On a bet idea (asks for your take)</Label>
      <Composer placeholder="Tail or fade? Make your case." sample={SAMPLES.take} onSubmit={fn()} />
    </>
  ),
};

/** The bet's handicapper and three people who took a side (never you — `users[0]` is you). */
const conversation = [handicappers[0], ...users.slice(1, 4)];

/** Typing "@" lists the people in this conversation; "@ma" narrows it; tapping one inserts their @handle. */
export const Mentions: Story = {
  name: 'Composer · @mention someone in the conversation',
  render: () => (
    <>
      <Label first>Type @: the handicapper and everyone who took a side</Label>
      <Composer prefill="@" mentionables={conversation} onSubmit={fn()} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getAllByRole('option')).toHaveLength(conversation.length);
    const input = c.getByRole('textbox');
    await userEvent.type(input, 'fade');
    await expect(c.getAllByRole('option')).toHaveLength(1);
    await expect(c.getByRole('option')).toHaveTextContent('@fadequeen');
    await userEvent.click(c.getByRole('option'));
    await expect(input).toHaveValue('@fadequeen ');
    await expect(c.queryByRole('listbox')).toBeNull();
  },
};

/** The list as it opens: no interaction, for a visual check. */
export const MentionsOpen: Story = {
  name: 'Composer · @mention list open',
  render: () => <Composer prefill="@" mentionables={conversation} onSubmit={fn()} />,
};

export const Autofill: Story = {
  name: 'Autofill · tap an empty field (prototype)',
  render: () => (
    <AutofillContext.Provider value>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1 }}>
        In the prototype, tapping an empty field fills in a sample so testers can move on without typing. Plain screen stories leave it off.
      </Typography>
      <Box>
        <Composer placeholder="Tap to autofill" sample={SAMPLES.comment} onSubmit={fn()} />
      </Box>
    </AutofillContext.Provider>
  ),
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByPlaceholderText('Tap to autofill');
    await userEvent.click(input);
    await expect(input).toHaveValue(SAMPLES.comment);
  },
};
