/**
 * Why a pick in the review queue was rejected: one tap in the Reject sheet. Saved at the front of
 * the review_log note as "[reason:<key>]" (no schema change), so the engine's review report
 * (engine/src/review-report.ts) can count them and, later, a model can learn from them.
 */
export const REJECT_REASONS = [
  { key: 'played', label: 'Already played', hint: 'A recap or a cashed bet (✅/❌)' },
  { key: 'not_bet', label: 'Not a bet', hint: 'An opinion, promo or joke' },
  { key: 'wrong_game', label: 'Wrong game or line', hint: 'Matched to the wrong game, or the line is off' },
  { key: 'duplicate', label: 'Duplicate', hint: 'Already in ROAR from another post or show' },
  { key: 'lean', label: 'Just a lean', hint: 'Likes it but isn’t betting it' },
  { key: 'other', label: 'Other', hint: 'Say why in the note' },
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number]['key'];

const TAG = /^\[reason:([a-z_]+)\]\s*/;

/** The note as saved: "[reason:played] the note", or just the note without a reason. */
export const noteWithReason = (reason: RejectReason | null, note: string) => {
  const n = note.trim();
  return reason ? `[reason:${reason}]${n ? ` ${n}` : ''}` : n;
};

/** A saved note's reason and the words after it (unknown or missing reason → null). */
export function reasonOf(saved: string | null | undefined): { reason: RejectReason | null; note: string } {
  const m = TAG.exec(saved ?? '');
  const reason = m && REJECT_REASONS.some((r) => r.key === m[1]) ? (m[1] as RejectReason) : null;
  return { reason, note: (saved ?? '').replace(TAG, '') };
}
