/**
 * line_snapshots is a history: `load` writes the first price per leg and book, and
 * `refresh-lines` adds a row whenever a book's line or price moves. Anything that wants
 * "the price" (grading, rematch, the app's current_lines view) reads the newest row per
 * book; this is that rule for rows already fetched.
 */
export function latestPerBook<T extends { book: string; captured_at: string }>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    const cur = best.get(r.book);
    if (!cur || Date.parse(r.captured_at) > Date.parse(cur.captured_at)) best.set(r.book, r);
  }
  return [...best.values()];
}
