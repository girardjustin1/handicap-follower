/**
 * public.share_card against the real Supabase project — skipped unless LIVE_SUPABASE=1.
 *
 *   LIVE_SUPABASE=1 pnpm vitest run --project=sync src/share/share.integration.test.ts
 *
 * As anon (the publishable key from .env.local, like the Vercel functions): a confirmed idea
 * comes back with public fields only; a needs-review idea and an unknown id come back null;
 * the tables themselves stay closed.
 */
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { fromRpc } from './card';

const ON = process.env.LIVE_SUPABASE === '1';
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const TOP = ['attribution', 'bet_type', 'guest', 'guest_name', 'handicapper', 'id', 'legs', 'lines', 'result', 'stated_price', 'teaser_points'];
const LEG = ['away', 'away_abbr', 'home', 'home_abbr', 'result', 'selection', 'sport', 'starts_at', 'stated_line'];
const PERSON = ['handle', 'hue', 'name', 'slug', 'verified'];

describe.runIf(ON)('share_card (live)', () => {
  const anon = () => createClient(URL!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const card = async (id: string) => (await anon().rpc('share_card', { p_idea: id })).data as Record<string, unknown> | null;

  it('a confirmed idea: public fields only', async () => {
    // Cody Brown's Brock Bowers call (confirmed).
    const row = await card('cbbcab2c-8c5e-47b4-b116-6481ca8b00f2');
    expect(row).not.toBeNull();
    expect(Object.keys(row!).sort()).toEqual(TOP);
    expect(Object.keys((row!.legs as object[])[0]).sort()).toEqual(LEG);
    expect(Object.keys(row!.handicapper as object).sort()).toEqual(PERSON);
    expect(JSON.stringify(row)).not.toMatch(/tails|fades|comments|review_status|link_url/);
    expect(fromRpc(row)?.who.name).toBe('Cody Brown');
  });

  it('needs-review and unknown ids: null', async () => {
    expect(await card('d6f06bcf-2024-4f5b-abc6-0ea7597019c5')).toBeNull();
    expect(await card('00000000-0000-0000-0000-000000000000')).toBeNull();
  });

  it('anon still reads no table', async () => {
    const { error } = await anon().from('bet_ideas').select('id').limit(1);
    expect(error?.code).toBe('42501');
  });
});
