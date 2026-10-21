/** SAMPLE weekly review report for the Review queue stories (invented numbers, not real decisions). */
import type { ReviewReport } from '../domain/reviewReport';

export const sampleReviewReport: ReviewReport = {
  week: 'Oct 13 – Oct 19',
  confirmed: 31,
  rejected: 24,
  bands: [
    { label: '< 0.50', decisions: 6, confirmed: 0 },
    { label: '0.50–0.59', decisions: 11, confirmed: 2 },
    { label: '0.60–0.69', decisions: 26, confirmed: 24 },
    { label: '0.70–0.74', decisions: 12, confirmed: 5 },
  ],
  cappers: [
    { name: 'Cody Brown', confirmed: 14, rejected: 0, topReason: null },
    { name: 'Hold The Phone', confirmed: 9, rejected: 6, topReason: 'duplicate' },
    { name: 'Goated Gambler77', confirmed: 1, rejected: 9, topReason: 'played' },
    { name: 'Nick Kostos', confirmed: 7, rejected: 9, topReason: 'not_bet' },
  ],
  reasons: { played: 10, not_bet: 7, duplicate: 4, wrong_game: 2, none: 1 },
  suggestions: ['0.60–0.69: you kept 24 of 26 — this band could publish on its own.'],
};
