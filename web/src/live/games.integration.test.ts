/**
 * Live games against the real Supabase project — skipped unless LIVE_SUPABASE=1.
 *
 *   LIVE_SUPABASE=1 pnpm vitest run --project=sync src/live/games.integration.test.ts
 *
 *   * anon (publishable key): `games` / `game_plays` are closed (signed-in users only).
 *   * the service role (repo-root .env, never logged) reads what `pnpm live-games` wrote
 *     through the app's own loaders, and turns it into the Game screen's state.
 *   * Realtime: a throwaway test game (event id e2e-live-<random>, team TST — on no one's
 *     board) gets a new play upserted; the app's subscription must deliver it. The test
 *     game and its plays are deleted afterwards (cascade).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { feedFromRows, fetchGames, fetchPlays, subscribeGames, subscribePlays, type GamePlayRow, type GameRow } from './games';
import { stateAt } from '../domain/game';

const ON = process.env.LIVE_SUPABASE === '1';
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** SUPABASE_SERVICE_ROLE_KEY from the repo-root .env (the engine's), read here and never printed. */
function serviceKey() {
  try {
    const env = readFileSync(new globalThis.URL('../../../.env', import.meta.url), 'utf8');
    return /^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m.exec(env)?.[1].trim().replace(/^["']|["']$/g, '');
  } catch {
    return undefined;
  }
}

describe.runIf(ON)('live games in Supabase', () => {
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const anon = () => createClient(URL!, KEY!, opts);
  const service = () => createClient(URL!, serviceKey()!, opts);
  const testId = `e2e-live-${Math.random().toString(36).slice(2, 10)}`;

  afterAll(async () => {
    if (serviceKey()) await service().from('games').delete().eq('rundown_event_id', testId);
  });

  it('signed out: games and plays are closed to anon', async () => {
    const sb = anon();
    for (const t of ['games', 'game_plays']) expect((await sb.from(t).select('*').limit(1)).error?.code).toBe('42501');
  });

  it('reads what the engine wrote and builds the Game screen state from it', { timeout: 30_000 }, async () => {
    expect(serviceKey(), 'SUPABASE_SERVICE_ROLE_KEY in the repo-root .env').toBeTruthy();
    const sb = service();
    const rows = await fetchGames(sb);
    expect(rows.length).toBeGreaterThan(0);
    const summary = [];
    for (const r of rows) {
      const plays = await fetchPlays(sb, r.rundown_event_id);
      const g = stateAt(feedFromRows(r, plays));
      summary.push(`${r.sport} ${r.away_abbr} @ ${r.home_abbr}: ${r.status} · ${g.phase} · ${g.score.away}–${g.score.home} · ${plays.length} plays`);
      if (/^STATUS_FINAL/.test(r.status ?? '')) expect(g.phase).toBe('final');
      if (plays.length) expect(g.plays.at(-1)!.seq).toBe(Math.max(...plays.map((p) => p.seq)));
    }
    console.log(summary.join('\n'));
  });

  it('Realtime: a new play and a score change arrive without a reload', { timeout: 30_000 }, async () => {
    const sb = service();
    const game: GameRow = {
      rundown_event_id: testId, sport: 'NFL', away_name: 'Test Away', home_name: 'Test Home', away_abbr: 'TST', home_abbr: 'TSH',
      starts_at: new Date().toISOString(), status: 'STATUS_IN_PROGRESS', score_away: 0, score_home: 0, period: 1, clock: '15:00', situation: null,
      by_period: { away: [0], home: [0] }, venue: null, broadcast: null, spread_history: null, updated_at: new Date().toISOString(),
    };
    expect((await sb.from('games').insert(game)).error).toBeNull();

    const gotPlay = new Promise<GamePlayRow>((resolve) => {
      const ready = new Promise<void>((ok) => {
        const stop = subscribePlays(sb, testId, (r) => (stop(), resolve(r)), (s) => s === 'SUBSCRIBED' && ok());
      });
      void ready.then(async () => {
        const play: GamePlayRow = { event_id: testId, seq: 1, q: 1, clock: '14:55', team: 'TST', type: 'rushing_touchdown', text: 'E2E test touchdown', scoring: true, score_away: 7, score_home: 0, at: new Date().toISOString(), yards: 75, situation: '1st & 10 at TST 25', players: [] };
        const { error } = await sb.from('game_plays').upsert(play, { onConflict: 'event_id,seq' });
        expect(error).toBeNull();
      });
    });
    const gotGame = new Promise<GameRow>((resolve) => {
      const stop = subscribeGames(sb, (r) => r.rundown_event_id === testId && r.score_away === 7 && (stop(), resolve(r)), async (s) => {
        if (s === 'SUBSCRIBED') await sb.from('games').update({ score_away: 7, by_period: { away: [7], home: [0] }, updated_at: new Date().toISOString() }).eq('rundown_event_id', testId);
      });
    });
    const [play, row] = await Promise.all([gotPlay, gotGame]);
    expect(play.text).toBe('E2E test touchdown');
    const g = stateAt(feedFromRows(row, [play]));
    expect([g.phase, g.score.away, g.last?.text]).toEqual(['live', 7, 'E2E test touchdown']);
    console.log(`Realtime delivered play ${play.seq} and the score ${row.score_away}–${row.score_home} for ${testId}`);
  });
});
