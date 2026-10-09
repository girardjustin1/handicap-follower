import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Composer } from './social';
import { AutofillContext, SAMPLES } from './autofill';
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
      <Label first>Empty: $ tags a bet, @ mentions someone</Label>
      <Composer onSubmit={fn()} />
      <Label>Typed: send turns blue, Enter sends</Label>
      <Composer prefill="Hook won’t matter if Atlanta wins by a touchdown." onSubmit={fn()} />
      <Label>On a bet idea (asks for your take)</Label>
      <Composer placeholder="Tail or fade? Make your case." sample={SAMPLES.take} onSubmit={fn()} />
    </>
  ),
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
