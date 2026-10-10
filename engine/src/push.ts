/**
 * Web Push: sends the Inbox rows `pnpm notify` wrote (and the @mention rows the database's
 * takes/replies triggers write) to the lock screens of the devices
 * that turned notifications on (public.push_subscriptions), honoring each person's
 * per-kind switches (profile_settings.push_*). Service role; idempotent — every row is
 * claimed (pushed_at) before it's sent, so a second run, or two runs at once, send nothing new.
 *
 *   pnpm push                          # everything not pushed yet
 *   pnpm push --dry-run                # what it would send, writes nothing
 *   pnpm push --only-user user_abc     # one Clerk user only (tests)
 *   pnpm push --max-age 6h             # rows older than this are marked done, not sent (default 6h)
 *   pnpm push --test --only-user user_abc   # a sample alert to that user's devices (no Inbox row)
 *
 * Run it right after notify (the owner's scheduled engine-run.sh):
 *   pnpm -s notify || echo "notify exited $?"
 *   pnpm -s push || echo "push exited $?"
 *
 * Per row: kind switched off, or no device subscribed before the row was written → marked
 * done with push_devices 0. Otherwise one push per device: 2xx counts, 404/410 deletes the
 * subscription (the browser dropped it; a 404 on a minutes-old one gets one more try), anything else bumps its failure count (deleted
 * after 10 in a row). Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in .env.
 * Prints counts and titles only — never keys or endpoints.
 *
 * The planning, payloads and the send loop live in supabase/functions/_shared/push-core.ts
 * (shared with the x-checks Edge Function) and are re-exported here; this file adds the
 * web-push sender and the CLI.
 */
import webpush from 'web-push';
import { rest } from './supabase.ts';
import { parseSince } from './notify.ts';
import { TEST_PAYLOAD, deliver, pushQueued, subsFor, type Send } from '../../supabase/functions/_shared/push-core.ts';

export * from '../../supabase/functions/_shared/push-core.ts';

export interface Args {
  dryRun: boolean;
  onlyUser: string | null;
  maxAge: string;
  test: boolean;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { dryRun: false, onlyUser: null, maxAge: '6h', test: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${k} needs a value`);
      return v;
    };
    if (k === '--dry-run') a.dryRun = true;
    else if (k === '--only-user') a.onlyUser = val();
    else if (k === '--max-age') a.maxAge = val();
    else if (k === '--test') a.test = true;
    else throw new Error(`Unknown option ${k}. Use --dry-run, --only-user <clerk id>, --max-age 6h, --test`);
  }
  if (a.onlyUser && !/^user_[A-Za-z0-9]+$/.test(a.onlyUser)) throw new Error('--only-user takes a Clerk user id (user_…)');
  if (a.test && !a.onlyUser) throw new Error('--test needs --only-user <clerk id>');
  if (!/^\d+\s*[mhd]$/i.test(a.maxAge)) throw new Error('--max-age: use 90m, 6h or 2d');
  return a;
}

// ---------------------------------------------------------------------------
// I/O
// ---------------------------------------------------------------------------

function vapid() {
  const pub = process.env.VAPID_PUBLIC_KEY ?? '';
  const priv = process.env.VAPID_PRIVATE_KEY ?? '';
  const subject = process.env.VAPID_SUBJECT ?? '';
  if (!pub || !priv || !subject) throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set in .env');
  webpush.setVapidDetails(subject, pub, priv);
}

/** The web-push package's send (VAPID set by vapid()). */
const send: Send = async (sub, body, opts) => {
  try {
    const res = await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { ...opts, timeout: 15_000 });
    return { status: res.statusCode };
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string };
    return { status: err.statusCode, why: String(err.body || err.message || '') };
  }
};
const log = (s: string) => console.log(s);

export async function runTest(args: Args) {
  vapid();
  const subs = await subsFor(rest, [args.onlyUser!]);
  console.log(`push --test · one user · ${subs.length} device(s)`);
  if (args.dryRun) return { sent: 0, devices: subs.length };
  const counts = { gone: 0, failed: 0 };
  let sent = 0;
  for (const s of subs) if (await deliver(rest, send, s, TEST_PAYLOAD(`test-${Date.now()}`), null, counts, log)) sent++;
  console.log(`sent ${sent} of ${subs.length} · removed ${counts.gone} · failed ${counts.failed}`);
  return { sent, devices: subs.length };
}

export async function run(args: Args, now = Date.now()) {
  if (!args.dryRun) vapid();
  return pushQueued(rest, send, { cutoff: parseSince(args.maxAge, now), onlyUser: args.onlyUser, dryRun: args.dryRun, now, log });
}

if (import.meta.main) {
  try {
    const args = parseArgs(process.argv.slice(2));
    await (args.test ? runTest(args) : run(args));
  } catch (e) {
    console.error(`push failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
