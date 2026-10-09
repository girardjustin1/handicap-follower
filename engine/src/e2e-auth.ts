/**
 * End-to-end check that a real Clerk session works against Supabase with the
 * access rules we wrote. Creates a throwaway Clerk user, signs them in, makes
 * the same calls the app will make, then deletes everything it created.
 * Prints statuses only — never keys or tokens.
 *
 *   pnpm e2e-auth
 */
process.loadEnvFile(new URL('../../.env', import.meta.url));
process.loadEnvFile(new URL('../../web/.env.local', import.meta.url));

const CLERK = 'https://api.clerk.com/v1';
const clerkKey = process.env.CLERK_SECRET_KEY!;
// Accept either the base URL or one ending in /rest/v1 (as copied from the dashboard).
const sbUrl = process.env.SUPABASE_URL!.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const sbPublishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const sbSecret = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const clerk = (path: string, init: RequestInit = {}) =>
  fetch(`${CLERK}${path}`, { ...init, headers: { Authorization: `Bearer ${clerkKey}`, 'Content-Type': 'application/json', ...init.headers } });

const results: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, detail = '') => results.push([name, ok, detail]);

let userId: string | null = null;
try {
  // 1. Throwaway user (+clerk_test addresses never send real email)
  const stamp = Date.now();
  const u = await clerk('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [`e2e+clerk_test${stamp}@example.com`],
      password: `e2e-${stamp}-followthebets`,
      first_name: 'E2E',
      skip_password_checks: true,
    }),
  });
  const user = (await u.json()) as { id?: string; errors?: { message: string }[] };
  if (!u.ok || !user.id) throw new Error(`create user: HTTP ${u.status} ${user.errors?.[0]?.message ?? ''}`);
  userId = user.id;
  check('Clerk: create test user', true);

  // 2. Session + session token (what the app's getToken() returns)
  const s = await clerk('/sessions', { method: 'POST', body: JSON.stringify({ user_id: userId }) });
  const session = (await s.json()) as { id?: string; errors?: { message: string }[] };
  if (!s.ok || !session.id) throw new Error(`create session: HTTP ${s.status} ${session.errors?.[0]?.message ?? ''}`);
  const tk = await clerk(`/sessions/${session.id}/tokens`, { method: 'POST' });
  const { jwt } = (await tk.json()) as { jwt?: string };
  if (!tk.ok || !jwt) throw new Error(`session token: HTTP ${tk.status}`);
  const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()) as { sub?: string; role?: string; iss?: string };
  check('Clerk: session token issued', true, `role claim: ${claims.role ?? 'MISSING'}`);
  check('Clerk: token carries role=authenticated', claims.role === 'authenticated');

  const asUser = { apikey: sbPublishable, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' };
  const rest = (path: string, init: RequestInit = {}, headers: Record<string, string> = asUser) =>
    fetch(`${sbUrl}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } });

  // 3. Signed-in reads
  const h = await rest('handicappers?select=slug&order=slug');
  const hs = h.ok ? ((await h.json()) as { slug: string }[]) : [];
  check('Supabase accepts the Clerk token (read handicappers)', h.ok && hs.length === 4, `HTTP ${h.status} · ${hs.map((x) => x.slug).join(', ')}`);

  // 4. Create your own profile (id comes from the token)
  const p = await rest('profiles', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ handle: `e2e_${stamp % 100000}`, display_name: 'E2E Test' }),
  });
  const prof = p.ok ? ((await p.json()) as { id: string }[]) : [];
  check('Create your own profile', p.status === 201 && prof[0]?.id === claims.sub, `HTTP ${p.status} · id matches Clerk user: ${prof[0]?.id === claims.sub}`);

  // 5. Try to create a profile for someone else
  const p2 = await rest('profiles', { method: 'POST', body: JSON.stringify({ id: 'user_someone_else', handle: `e2e_x${stamp % 100000}`, display_name: 'Nope' }) });
  check('Blocked: creating a profile for someone else', !p2.ok, `HTTP ${p2.status}`);

  // 6. Follow a handicapper, and the follower count moves
  const nick = await rest('handicappers?slug=eq.kostos&select=id,followers');
  if (!nick.ok) throw new Error(`read Nick: HTTP ${nick.status}`);
  const [{ id: nickId, followers: before }] = (await nick.json()) as { id: string; followers: number }[];
  const f = await rest('follows', { method: 'POST', body: JSON.stringify({ target_kind: 'handicapper', target_id: nickId }) });
  const after = ((await (await rest(`handicappers?id=eq.${nickId}&select=followers`)).json()) as { followers: number }[])[0].followers;
  check('Follow Nick Kostos; follower count +1', f.status === 201 && after === before + 1, `HTTP ${f.status} · ${before} → ${after}`);

  // 7. Signed out (publishable key, no token) sees nothing
  const anon = await rest('handicappers?select=slug', {}, { apikey: sbPublishable });
  check('Blocked: signed-out read', !anon.ok, `HTTP ${anon.status}`);
} catch (e) {
  check('run', false, (e as Error).message);
} finally {
  // Clean up: profile (cascades to follows; trigger restores the count), then the Clerk user.
  if (userId) {
    const del = await fetch(`${sbUrl}/rest/v1/profiles?id=eq.${userId}`, { method: 'DELETE', headers: { apikey: sbSecret } });
    const cu = await clerk(`/users/${userId}`, { method: 'DELETE' });
    check('Cleanup: profile + follows deleted, Clerk user deleted', del.ok && cu.ok, `supabase ${del.status} · clerk ${cu.status}`);
  }
}

for (const [name, ok, detail] of results) console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
process.exitCode = results.every((r) => r[1]) ? 0 : 1;
