// ROAR live scores: the Mac backup's gate, for a runner whose engine predates the cloud
// poller (no `pnpm live-games --backup`). Installed beside live-games-run.sh in
// ~/Library/Application Support/ROAR/; versioned in engine/launchd/. No dependencies.
//
//   node live-games-gate.mjs check   <.env> <run id>   exit 0: poll (the lease is ours) · exit 3: skip
//   node live-games-gate.mjs release <.env> <run id>   keep the lease a minute more, record the Mac's pass
//
// The same rule as backupDecision in supabase/functions/_shared/live-core.ts (the numbers
// below are checked against it by engine/src/live-games.test.ts): skip while the cloud
// had a successful pass in the last 5 minutes, or is back and waiting for the Mac's
// lease; otherwise take the live_poller lease (atomic, in Postgres) so the cloud can't
// poll while the old engine does. Prints no key — only the decision.
import { readFileSync } from 'node:fs';

export const LIVE_INTERVAL_MS = 2 * 60 * 1000;
export const CLOUD_HEALTHY_MS = 2 * LIVE_INTERVAL_MS + 60 * 1000;
export const LIVE_HOLD_MS = 60 * 1000;
export const MAC_RUN_CAP_MS = 115 * 1000;
const PROJECT = 'onrsnvfdrmdabdfpbmfv';

function env(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

async function main() {
  const [cmd, envFile, runId] = process.argv.slice(2);
  if (!['check', 'release'].includes(cmd) || !envFile || !runId) throw new Error('usage: live-games-gate.mjs check|release <.env> <run id>');
  const e = env(envFile);
  const url = (e.SUPABASE_URL ?? '').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const key = e.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !key || new URL(url).hostname !== `${PROJECT}.supabase.co`) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing or not this project');
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
  const call = async (method, path, body) => {
    const res = await fetch(`${url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]}: HTTP ${res.status}`);
    return text ? JSON.parse(text) : null;
  };
  const now = Date.now();
  if (cmd === 'release') {
    await call('POST', 'rpc/live_poll_release', { p_run_id: runId, p_hold_seconds: LIVE_HOLD_MS / 1000, p_ok: true, p_next_wake: null, p_summary: { at: new Date(now).toISOString(), holder: 'mac', engine: 'pre-cloud runner' } });
    return 0;
  }
  const [row] = await call('GET', 'live_poller?id=eq.1&select=holder,heartbeat_at,cloud_waiting_at');
  const ago = (t) => (t ? now - Date.parse(t) : Infinity);
  if (row && ago(row.heartbeat_at) < CLOUD_HEALTHY_MS) {
    console.log(`cloud poller healthy (last pass ${Math.round(ago(row.heartbeat_at) / 1000)} s ago); skipping`);
    return 3;
  }
  if (row && row.holder === 'mac' && ago(row.cloud_waiting_at) < LIVE_INTERVAL_MS + LIVE_HOLD_MS) {
    console.log('cloud poller is back and waiting for the lease: standing aside; skipping');
    return 3;
  }
  const claim = await call('POST', 'rpc/live_poll_claim', { p_holder: 'mac', p_run_id: runId, p_run_seconds: MAC_RUN_CAP_MS / 1000 });
  if (!claim?.claimed) {
    console.log(`${claim?.holder ?? 'another'} poller holds the lease until ${claim?.lease_until}; skipping`);
    return 3;
  }
  console.log(`cloud poller quiet (${row?.heartbeat_at ? `last pass ${Math.round(ago(row.heartbeat_at) / 1000)} s ago` : 'never passed'}): polling`);
  return 0;
}

if (import.meta.main) {
  // Any failure (no network, Supabase down): skip — a pass couldn't write its rows anyway.
  process.exitCode = await main().catch((err) => {
    console.log(`gate unavailable (${err instanceof Error ? err.message : err}); skipping`);
    return 3;
  });
}
