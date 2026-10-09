/**
 * Checks each API key in ../.env with the cheapest call that proves it works,
 * and reports what the plan allows. Never prints a key.
 *
 *   cd engine && pnpm check-keys
 */
import Anthropic from '@anthropic-ai/sdk';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  console.log('No .env found at the repo root — copy .env.example to .env and fill it in.\n');
}

type Result = { name: string; ok: boolean; notes: string[] };
const results: Result[] = [];
const env = (k: string) => process.env[k]?.trim() || '';

function pick(headers: Headers, names: string[]) {
  return names.flatMap((n) => (headers.get(n) !== null ? [`${n}: ${headers.get(n)}`] : []));
}

async function theRundown(): Promise<Result> {
  const key = env('THERUNDOWN_API_KEY');
  if (!key) return { name: 'TheRundown', ok: false, notes: ['THERUNDOWN_API_KEY is empty'] };
  // Sport list: tiny response, enough to prove the key and read plan headers.
  const res = await fetch('https://therundown.io/api/v2/sports', { headers: { 'X-TheRundown-Key': key } });
  const notes = [`HTTP ${res.status}`, ...pick(res.headers, ['x-datapoints', 'x-data-delay-seconds', 'x-ratelimit-remaining', 'x-ratelimit-limit'])];
  // Stats policy headers tell us whether live box scores (for grading props) are on.
  const stats = await fetch('https://therundown.io/api/v2/stats', { headers: { 'X-TheRundown-Key': key } });
  notes.push(`stats HTTP ${stats.status}`, ...pick(stats.headers, ['x-stats-policy-version', 'x-stats-game-access', 'x-stats-live-access', 'x-stats-history-access']));
  return { name: 'TheRundown', ok: res.ok, notes };
}

async function x(): Promise<Result> {
  const token = env('X_BEARER_TOKEN');
  if (!token) return { name: 'X API', ok: false, notes: ['X_BEARER_TOKEN is empty'] };
  const headers = { Authorization: `Bearer ${token}` };
  const notes: string[] = [];
  let ok = false;
  for (const handle of ['TheKostos', 'FemiAbebefe']) {
    const res = await fetch(`https://api.x.com/2/users/by/username/${handle}`, { headers });
    ok ||= res.ok;
    const body = res.ok ? ((await res.json()) as { data?: { id: string } }) : null;
    notes.push(`@${handle}: HTTP ${res.status}${body?.data ? ` (user id ${body.data.id})` : ''}`);
    notes.push(...pick(res.headers, ['x-rate-limit-limit', 'x-rate-limit-remaining']).map((h) => `  ${h}`));
  }
  // Monthly post-read cap for the project — the clearest signal of the access tier.
  const usage = await fetch('https://api.x.com/2/usage/tweets', { headers });
  if (usage.ok) {
    const u = (await usage.json()) as { data?: { project_cap?: string; project_usage?: string; cap_reset_day?: number } };
    notes.push(`monthly post reads: ${u.data?.project_usage ?? '?'} of ${u.data?.project_cap ?? '?'} (resets day ${u.data?.cap_reset_day ?? '?'})`);
  } else {
    notes.push(`usage endpoint: HTTP ${usage.status} (not available on this tier)`);
  }
  return { name: 'X API', ok, notes };
}

async function anthropic(): Promise<Result> {
  if (!env('ANTHROPIC_API_KEY')) return { name: 'Anthropic', ok: false, notes: ['ANTHROPIC_API_KEY is empty'] };
  const client = new Anthropic();
  try {
    const ids: string[] = [];
    for await (const m of client.models.list({ limit: 20 })) ids.push(m.id);
    const target = 'claude-opus-5-5';
    return { name: 'Anthropic', ok: true, notes: [`${ids.length} models visible`, `${target}: ${ids.includes(target) ? 'available' : 'NOT in list'}`] };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { name: 'Anthropic', ok: false, notes: ['key rejected (401)'] };
    if (e instanceof Anthropic.PermissionDeniedError) return { name: 'Anthropic', ok: false, notes: ['key lacks permission (403)'] };
    if (e instanceof Anthropic.APIError) return { name: 'Anthropic', ok: false, notes: [`HTTP ${e.status}: ${e.message}`] };
    return { name: 'Anthropic', ok: false, notes: [`network error: ${(e as Error).message}`] };
  }
}

async function supabase(): Promise<Result> {
  const url = env('SUPABASE_URL').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return { name: 'Supabase', ok: false, notes: [`${!url ? 'SUPABASE_URL' : 'SUPABASE_SERVICE_ROLE_KEY'} is empty`] };
  const ref = new URL(url).hostname.split('.')[0];
  const kind = key.startsWith('sb_secret_') ? 'secret key (sb_secret_…)' : key.startsWith('sb_publishable_') ? 'PUBLISHABLE key — wrong one, need the secret key' : key.startsWith('eyJ') ? 'legacy JWT key' : 'unrecognised key format';
  // New-style keys go on the `apikey` header only; legacy JWTs also need Authorization.
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const auth = await fetch(`${url}/auth/v1/settings`, { headers });
  // The Data API root lists exposed tables only for an elevated key — proves it's the secret one.
  const rest = await fetch(`${url}/rest/v1/`, { headers });
  return {
    name: 'Supabase',
    ok: auth.ok && rest.ok,
    notes: [`project ref: ${ref}`, `key type: ${kind}`, `auth settings: HTTP ${auth.status}`, `data API: HTTP ${rest.status}`],
  };
}

async function clerk(): Promise<Result> {
  const key = env('CLERK_SECRET_KEY');
  if (!key) return { name: 'Clerk', ok: false, notes: ['CLERK_SECRET_KEY is empty'] };
  const kind = key.startsWith('sk_test_') ? 'development secret key' : key.startsWith('sk_live_') ? 'PRODUCTION secret key' : key.startsWith('pk_') ? 'PUBLISHABLE key — wrong one, need sk_…' : 'unrecognised format';
  const res = await fetch('https://api.clerk.com/v1/users/count', { headers: { Authorization: `Bearer ${key}` } });
  const body = res.ok ? ((await res.json()) as { total_count?: number }) : null;
  return { name: 'Clerk', ok: res.ok, notes: [`key type: ${kind}`, `HTTP ${res.status}${body ? ` · ${body.total_count} users` : ''}`] };
}

async function openai(): Promise<Result> {
  const key = env('OPENAI_API_KEY');
  if (!key) return { name: 'OpenAI (Whisper)', ok: false, notes: ['OPENAI_API_KEY is empty'] };
  // Listing models is free; a restricted key may be denied this but still allowed audio.
  const res = await fetch('https://api.openai.com/v1/models/whisper-1', { headers: { Authorization: `Bearer ${key}` } });
  const note = res.ok ? 'whisper-1 visible' : res.status === 401 ? 'key rejected' : res.status === 403 ? 'restricted key: model listing denied (audio may still be allowed)' : `HTTP ${res.status}`;
  return { name: 'OpenAI (Whisper)', ok: res.ok || res.status === 403, notes: [note] };
}

for (const check of [theRundown, x, anthropic, supabase, clerk, openai]) {
  try {
    results.push(await check());
  } catch (e) {
    results.push({ name: check.name, ok: false, notes: [`error: ${(e as Error).message}`] });
  }
}

for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.name}`);
  for (const n of r.notes) console.log(`    ${n}`);
}
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
