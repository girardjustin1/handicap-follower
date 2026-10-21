/**
 * The weekly review report, as the app shows it (Review queue → "Last week"). The engine computes
 * it from the owner's own one-by-one decisions (engine/src/review-report.ts); nothing here is
 * estimated. `suggestions` are the engine's, e.g. a confidence band you nearly always confirm.
 */
import type { RejectReason } from './rejectReasons';

export interface ReviewReport {
  /** "Oct 13 – Oct 19" style label of the week. */
  week: string;
  confirmed: number;
  rejected: number;
  bands: { label: string; decisions: number; confirmed: number }[];
  cappers: { name: string; confirmed: number; rejected: number; topReason: RejectReason | null }[];
  reasons: Partial<Record<RejectReason | 'none', number>>;
  suggestions: string[];
}

export const share = (a: number, n: number) => (n ? Math.round((a / n) * 100) : null);
