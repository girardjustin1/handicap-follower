/**
 * Against the real Supabase project — skipped unless LIVE_SUPABASE=1.
 *
 *   LIVE_SUPABASE=1 pnpm vitest run --project=sync src/live/live.integration.test.ts
 *
 * Signs nothing in. Uses the publishable key from .env.local (VITE_SUPABASE_*).
 *   * Signed out (anon): checks RLS/grants give no bet data — the owner's design.
 *   * Signed in: only when LIVE_SUPABASE_TOKEN holds a Clerk session JWT (e.g. from
 *     the browser console on the running app: `await Clerk.session.getToken()`).
 *     It then loads every page and prints the counts. The token is never logged.
 */
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { LiveDataError, loadLiveBets, loadLiveIdea, type LiveIdea } from './bets';

const ON = process.env.LIVE_SUPABASE === '1';
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const TOKEN = process.env.LIVE_SUPABASE_TOKEN;

const BET_TABLES = ['handicappers', 'episodes', 'moments', 'bet_ideas', 'bet_legs', 'idea_reasons', 'line_snapshots', 'current_lines', 'takes', 'replies', 'reactions'];

describe.runIf(ON)('live Supabase', () => {
  const anon = () => createClient(URL!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

  it('is configured', () => {
    expect(URL).toMatch(/^https:\/\/onrsnvfdrmdabdfpbmfv\.supabase\.co/);
    expect(KEY).toBeTruthy();
  });

  it('signed out: every bet table is closed to anon', async () => {
    const sb = anon();
    const results = await Promise.all(BET_TABLES.map(async (t) => [t, (await sb.from(t).select('*').limit(1)).error?.code ?? 'readable'] as const));
    console.log('anon:', Object.fromEntries(results));
    for (const [, code] of results) expect(code).toBe('42501');
  });

  it('signed out: the loaders say "sign in"', async () => {
    await expect(loadLiveBets(anon())).rejects.toMatchObject({ kind: 'signed-out' });
    await expect(loadLiveIdea(anon(), '6c4ad2f2-bfed-4e39-afbf-bee927c7e327')).rejects.toBeInstanceOf(LiveDataError);
  });

  it.runIf(!!TOKEN)('signed in: loads every page, newest first', { timeout: 60_000 }, async () => {
    const sb = createClient(URL!, KEY!, { accessToken: async () => TOKEN! });
    const ideas: LiveIdea[] = [];
    const episodes = new Set<string>();
    let moments = 0;
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await loadLiveBets(sb, { limit: 50, cursor });
      page.episodes.forEach((e) => episodes.add(e.id));
      moments += page.moments.length;
      ideas.push(...page.ideas);
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 50);
    const by = (k: (i: LiveIdea) => string) => ideas.reduce<Record<string, number>>((a, i) => ((a[k(i)] = (a[k(i)] ?? 0) + 1), a), {});
    console.log({
      pages,
      episodes: episodes.size,
      moments,
      ideas: ideas.length,
      perHandicapper: by((i) => i.handicapperId),
      withLines: ideas.filter((i) => i.lines.length || i.legLines?.some((l) => l.length)).length,
      match: by((i) => i.match.status),
      review: by((i) => i.reviewStatus),
    });
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.every((i) => i.linesAreSample === false)).toBe(true);
    expect(new Set(ideas.map((i) => i.id)).size).toBe(ideas.length);

    // What friends see: confirmed ideas only, and only moments that have one.
    const confirmed = await loadLiveBets(sb, { confirmedOnly: true, limit: 200 });
    console.log('confirmedOnly:', { moments: confirmed.moments.length, ideas: confirmed.ideas.length, nextCursor: confirmed.nextCursor });
    expect(confirmed.ideas.every((i) => i.reviewStatus === 'confirmed')).toBe(true);
    expect(confirmed.moments.every((m) => m.ideaIds.length > 0)).toBe(true);
    expect(confirmed.ideas.length).toBe(ideas.filter((i) => i.reviewStatus === 'confirmed').length);

    const allin = await loadLiveBets(sb, { handicapperIds: ['allin'], limit: 200 });
    console.log('allin:', { episodes: allin.episodes.length, moments: allin.moments.length, ideas: allin.ideas.length });
    const detail = await loadLiveIdea(sb, ideas[0].id);
    expect(detail?.idea.id).toBe(ideas[0].id);
  });
});
