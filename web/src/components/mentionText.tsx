import { useContext, useMemo, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import type { Person } from '../domain/types';
import { splitMentions } from '../domain/mentions';
import { MentionContext, type Links } from './mentionLinks';

/**
 * @mentions in posted takes and replies: every "@handle" is highlighted (primary, bold). One that
 * names a handicapper we know (@TheKostos) is also a link to their profile; a ROAR user's
 * handle is only highlighted. The rule is the composer's (mentionQuery in social.tsx) and the
 * database trigger's that writes mention alerts: an @ at the start or after whitespace, then
 * letters, digits, _ or . — trailing dots are punctuation, not part of the handle.
 */

/** Which handles open a profile, and how. Without it, mentions are highlighted but not links. */
export function MentionLinks({ handicappers, onOpen, children }: { handicappers: Pick<Person, 'id' | 'handle'>[]; onOpen?: (id: string) => void; children: ReactNode }) {
  const value = useMemo<Links>(() => {
    const byHandle = new Map(handicappers.map((h) => [h.handle.toLowerCase(), h.id]));
    return { capperOf: (handle) => byHandle.get(handle.toLowerCase()), onOpenCapper: onOpen };
  }, [handicappers, onOpen]);
  return <MentionContext.Provider value={value}>{children}</MentionContext.Provider>;
}

const mentionSx = { color: 'primary.main', fontWeight: 700 } as const;

/** A post's text with its @mentions highlighted, and handicappers' handles linked to their profile. */
export function MentionText({ text }: { text: string }) {
  const { capperOf, onOpenCapper } = useContext(MentionContext);
  return (
    <>
      {splitMentions(text).map((p, i) => {
        if (p.kind === 'text') return p.text;
        const id = onOpenCapper ? capperOf(p.handle) : undefined;
        if (!id) return <Box key={i} component="span" sx={mentionSx}>@{p.handle}</Box>;
        return (
          <ButtonBase
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              onOpenCapper?.(id);
            }}
            aria-label={`@${p.handle}'s profile`}
            sx={{ font: 'inherit', ...mentionSx, verticalAlign: 'baseline', borderRadius: 0.5, '&:hover': { textDecoration: 'underline' } }}
          >
            @{p.handle}
          </ButtonBase>
        );
      })}
    </>
  );
}
