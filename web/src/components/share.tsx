/**
 * The share arrow under a bet post. Tapping it opens the phone's share sheet with the bet's
 * link (/s/idea/<id>, which previews with that bet's own image); on a laptop it copies the
 * link and App shows a toast through ShareNoteContext. Without a provider (Storybook) the
 * copy still happens, just without a toast.
 */
import { createContext, useContext } from 'react';
import ButtonBase from '@mui/material/ButtonBase';
import ReplyRounded from '@mui/icons-material/ReplyRounded';
import { shareUrl } from '../account/types';
import type { ShareTarget } from '../share/link';

/** App's toast: called with "Link copied." when the link went to the clipboard. */
export const ShareNoteContext = createContext<((note: string) => void) | null>(null);

export function ShareButton({ target }: { target: ShareTarget }) {
  const note = useContext(ShareNoteContext);
  return (
    <ButtonBase
      aria-label="Share"
      onClick={(e) => {
        e.stopPropagation();
        void shareUrl(target).then((n) => {
          if (n) note?.(n);
        });
      }}
      sx={{ borderRadius: 1, px: 0.5, minHeight: 32, color: 'text.secondary' }}
    >
      <ReplyRounded sx={{ fontSize: 22, transform: 'scaleX(-1)' }} />
    </ButtonBase>
  );
}
