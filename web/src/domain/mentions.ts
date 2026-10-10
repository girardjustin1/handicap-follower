/**
 * @mentions in a post's text. Same rule as the composer (mentionQuery in components/social.tsx)
 * and the database trigger that writes mention alerts
 * (supabase/migrations/20261010201000_mention_alerts.sql): an @ at the start or after
 * whitespace, then letters, digits, _ or . — trailing dots are punctuation, not the handle.
 */

export type MentionPart = { kind: 'text'; text: string } | { kind: 'mention'; handle: string };

const MENTION = /(^|\s)@([A-Za-z0-9_.]+)/g;

/** Plain text and @mentions, in order. Joining every part's text gives back the original. */
export function splitMentions(text: string): MentionPart[] {
  const out: MentionPart[] = [];
  let plain = '';
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    const handle = m[2].replace(/\.+$/, '');
    if (!handle) continue;
    const at = m.index + m[1].length;
    plain += text.slice(last, at);
    if (plain) out.push({ kind: 'text', text: plain });
    plain = '';
    out.push({ kind: 'mention', handle });
    last = at + 1 + handle.length;
  }
  plain += text.slice(last);
  if (plain) out.push({ kind: 'text', text: plain });
  return out;
}
