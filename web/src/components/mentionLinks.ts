import { createContext, useContext } from 'react';
import { splitMentions } from '../domain/mentions';

/** Which @handles are links (handicappers we know) and where they go. Provided by <MentionLinks> (mentionText.tsx). */
export interface Links {
  /** The handicapper a handle names (case-insensitive), as their profile id; undefined for anyone else. */
  capperOf: (handle: string) => string | undefined;
  onOpenCapper?: (id: string) => void;
}

export const MentionContext = createContext<Links>({ capperOf: () => undefined });

/** Does this text mention a handicapper that would render as a link? (Then don't wrap it in a button.) */
export function useHasMentionLink(text: string | undefined): boolean {
  const { capperOf, onOpenCapper } = useContext(MentionContext);
  return !!text && !!onOpenCapper && splitMentions(text).some((p) => p.kind === 'mention' && !!capperOf(p.handle));
}

