/**
 * Who can use the review queue (#/review in the app). Looks the person up in Clerk
 * and writes their Clerk user id to public.admins with the secret key.
 *
 *   pnpm make-admin you@example.com         # or a phone: "(201) 555-0100", +12015550100
 *   pnpm make-admin --list                  # who is an admin now
 *   pnpm make-admin --remove you@example.com
 *
 *   pnpm make-admin --dev you@example.com   # a development-instance account (localhost/previews)
 *
 * Uses the PRODUCTION Clerk instance (CLERK_SECRET_KEY_PROD, the www.roarbet.app accounts) by
 * default; --dev uses CLERK_SECRET_KEY. Also needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in ../.env.
 * Prints names, emails and statuses only — never keys or tokens.
 */
import { rest } from './supabase.ts';

const CLERK = 'https://api.clerk.com/v1';

export interface ClerkUser {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email_addresses?: { email_address: string }[];
  phone_numbers?: { phone_number: string }[];
}

export type Lookup = { kind: 'id'; value: string } | { kind: 'email'; value: string } | { kind: 'phone'; value: string };

/** An email, a US/E.164 phone number, or a Clerk user id. Null when it's none of those. */
export function parseWho(input: string): Lookup | null {
  const s = input.trim();
  if (/^user_[A-Za-z0-9]+$/.test(s)) return { kind: 'id', value: s };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { kind: 'email', value: s.toLowerCase() };
  const digits = s.replace(/[^\d]/g, '');
  if (s.startsWith('+') && digits.length >= 8 && digits.length <= 15) return { kind: 'phone', value: `+${digits}` };
  if (digits.length === 10) return { kind: 'phone', value: `+1${digits}` };
  if (digits.length === 11 && digits.startsWith('1')) return { kind: 'phone', value: `+${digits}` };
  return null;
}

export function describeUser(u: ClerkUser): string {
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ') || '(no name)';
  const contact = u.email_addresses?.[0]?.email_address ?? u.phone_numbers?.[0]?.phone_number ?? 'no email or phone';
  return `${name} · ${contact} · ${u.id}`;
}

// Production accounts (www.roarbet.app) unless --dev is passed.
const useDev = process.argv.includes('--dev');
if (useDev) process.argv.splice(process.argv.indexOf('--dev'), 1);

function clerkKey(): string {
  const name = useDev ? 'CLERK_SECRET_KEY' : 'CLERK_SECRET_KEY_PROD';
  const key = process.env[name] ?? '';
  if (!key) throw new Error(`${name} must be set in .env`);
  return key;
}

async function clerk<T>(path: string): Promise<T> {
  const res = await fetch(`${CLERK}${path}`, { headers: { Authorization: `Bearer ${clerkKey()}` } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Clerk GET ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

export async function findUser(who: Lookup): Promise<ClerkUser | null> {
  if (who.kind === 'id') {
    try {
      return await clerk<ClerkUser>(`/users/${encodeURIComponent(who.value)}`);
    } catch (e) {
      if (String((e as Error).message).includes('HTTP 404')) return null;
      throw e;
    }
  }
  const param = who.kind === 'email' ? 'email_address' : 'phone_number';
  const users = await clerk<ClerkUser[]>(`/users?${param}=${encodeURIComponent(who.value)}&limit=2`);
  return users[0] ?? null;
}

interface AdminRow {
  user_id: string;
  added_at: string;
}

async function list() {
  const rows = await rest<AdminRow[]>('GET', 'admins?select=user_id,added_at&order=added_at', undefined, '');
  if (!rows.length) {
    console.log('No admins yet. Add one with: pnpm make-admin <email-or-phone>');
    return;
  }
  console.log(`${rows.length} admin${rows.length === 1 ? '' : 's'}:`);
  for (const r of rows) {
    const u = await findUser({ kind: 'id', value: r.user_id }).catch(() => null);
    console.log(`  ${u ? describeUser(u) : `${r.user_id} (no longer in Clerk)`} · added ${r.added_at.slice(0, 10)}`);
  }
}

async function resolve(input: string): Promise<ClerkUser | null> {
  const who = parseWho(input);
  if (!who) {
    console.error(`"${input}" isn't an email, a phone number or a Clerk user id.`);
    process.exitCode = 2;
    return null;
  }
  const u = await findUser(who);
  if (!u) {
    console.error(
      `No ROAR account for ${who.value} yet. Sign up in the app first (Welcome → Get started, with that ${who.kind === 'phone' ? 'phone' : 'email'}), then run this again.`,
    );
    process.exitCode = 1;
  }
  return u;
}

async function add(input: string) {
  const u = await resolve(input);
  if (!u) return;
  const existing = await rest<AdminRow[]>('GET', `admins?user_id=eq.${encodeURIComponent(u.id)}&select=user_id`, undefined, '');
  if (existing.length) {
    console.log(`Already an admin: ${describeUser(u)}`);
    return;
  }
  await rest('POST', 'admins', { user_id: u.id });
  console.log(`Admin added: ${describeUser(u)}`);
  console.log('Open the app → Account → Review queue (reload if it was already open).');
}

async function remove(input: string) {
  const who = parseWho(input);
  // Allow removing an id even if the Clerk user is gone.
  const id = who?.kind === 'id' ? who.value : (await resolve(input))?.id;
  if (!id) return;
  const gone = await rest<AdminRow[]>('DELETE', `admins?user_id=eq.${encodeURIComponent(id)}`, undefined, 'return=representation');
  console.log(gone.length ? `Admin removed: ${id}` : `${id} wasn't an admin.`);
}

const USAGE = 'Usage: pnpm make-admin <email-or-phone> | --list | --remove <email-or-phone>';

async function main(argv: string[]) {
  const [first, second] = argv;
  if (!first || first === '--help' || first === '-h') return console.log(USAGE);
  if (first === '--list') return list();
  if (first === '--remove') {
    if (!second) {
      console.error(USAGE);
      process.exitCode = 2;
      return;
    }
    return remove(second);
  }
  return add(first);
}

if (import.meta.main) {
  await main(process.argv.slice(2)).catch((e) => {
    console.error(String((e as Error).message ?? e));
    process.exitCode = 1;
  });
}
