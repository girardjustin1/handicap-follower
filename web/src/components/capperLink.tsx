/**
 * A capper's avatar or name that opens their profile, anywhere in the app. Inside a tappable row
 * it stops the tap from also opening the row. Without `onOpen` it renders its children as-is.
 */
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import ButtonBase from '@mui/material/ButtonBase';

export function CapperLink({ name, onOpen, children, inline = false, block = false, focusable = true }: {
  name: string;
  onOpen?: () => void;
  children: ReactNode;
  /** Text inside a line ("Drew Dinsick · 3-leg parlay"). */
  inline?: boolean;
  /** A whole header (avatar, name and tagline) as one tap target. */
  block?: boolean;
  /** Tap-only (out of the tab order): an avatar beside a name that is already a link. */
  focusable?: boolean;
}) {
  if (!onOpen) return <>{children}</>;
  return (
    <ButtonBase
      component={block ? 'div' : 'span'}
      aria-label={`${name}'s profile`}
      tabIndex={focusable ? 0 : -1}
      onClick={(e: MouseEvent) => { e.stopPropagation(); onOpen(); }}
      onKeyDown={(e: KeyboardEvent) => e.stopPropagation()}
      sx={{ display: inline ? 'inline' : block ? 'flex' : 'inline-flex', alignItems: block ? 'center' : undefined, gap: block ? 1.25 : undefined, borderRadius: inline || block ? 1 : 99, font: 'inherit', color: 'inherit', verticalAlign: 'baseline', textAlign: 'left', flexShrink: 0 }}
    >
      {children}
    </ButtonBase>
  );
}
