/**
 * Which Discord channels `pnpm discord-import` reads from ROAR Capture's database, and who
 * a message's bets belong to. Edit this file to add a channel or map a capper.
 *
 * ROAR Capture (mac/RoarCapture) only sees what this Mac's notifications show: the author's
 * display name, the channel name and the server name — never Discord ids. So everything
 * here matches on names, loosely (case, emoji, '#' and punctuation ignored, like the app);
 * a channel whose `server` is null matches that channel name on any server.
 *
 * Attribution, per message:
 *   1. (server, channel, author) in `authors` → that handicapper's own bets (attribution
 *      own). Only map an author to a handicapper row that exists — creating one for a
 *      Discord capper is the owner's call (see the README).
 *   2. otherwise → the channel's `host` handicapper, with the author as a guest
 *      (guest_name = author).
 *   3. no `host` and no mapping → the message is kept in captured_messages with its
 *      extracted bets and status `needs_mapping`; nothing is loaded (and nothing is paid
 *      twice: a later run loads the stored extraction once a host or mapping exists).
 *   Every Discord idea starts `needs_review`, mapped or not.
 */

export interface DiscordChannel {
  /** Display name of the server as notifications show it; null = any server. */
  server: string | null;
  /** The server's Discord id, for reference only (notifications never show it). */
  serverId?: string;
  /** The channel's Discord id, for reference only. */
  channelId?: string;
  /** A label for logs, e.g. 'nfl-picks'. */
  label: string;
  /**
   * Words the channel's name must contain (normalized, whole words; any one is enough):
   * ['nfl'] matches '#🏈-nfl-picks'. Notifications carry channel names, not ids, and the
   * exact names aren't confirmed yet — every run prints the names it sees.
   */
  words: string[];
  /** Sport the channel is about — a hint for the extractor ('NBA/WNBA' lets it pick). */
  sport: string | null;
  /** Handicapper slug that unmapped authors' bets are filed under (as guests); null = none yet. */
  host: string | null;
  /** Author display name → handicapper slug. */
  authors: Record<string, string>;
}

/** Messages captured before this (US Eastern midnight) are ignored: the owner tracks last week on. */
export const DISCORD_CUTOFF = '2026-09-28';

/** Cody Brown's server name as notifications show it — not known yet; set it once a run prints it. */
const CODY_SERVER: string | null = null;
const CODY_SERVER_ID = '1513880652905185320';
/** Names Cody Brown's own messages show as. Unconfirmed — `pnpm discord-import` prints every author it sees. */
const CODY = { 'Cody': 'codybrown', 'Cody Brown': 'codybrown', 'CodyBrownBets': 'codybrown' };
const cody = (c: Pick<DiscordChannel, 'label' | 'words' | 'sport' | 'channelId'>): DiscordChannel => ({ server: CODY_SERVER, serverId: CODY_SERVER_ID, host: 'codybrown', authors: CODY, ...c });

/** First match wins, so the catch-all 'picks' entry is last. Owner confirmed Cody Brown's server 2026-10-09. */
export const DISCORD_CHANNELS: DiscordChannel[] = [
  cody({ label: 'nfl-picks', channelId: '1513883682040057987', words: ['nfl'], sport: 'NFL' }),
  cody({ label: 'nba/wnba-picks', channelId: '1513884075188949154', words: ['nba', 'wnba'], sport: 'NBA/WNBA' }),
  cody({ label: 'mlb-picks', channelId: '1513884017026662451', words: ['mlb'], sport: 'MLB' }),
  // Soccer isn't a sport the extractor's schema or the matcher covers: its picks come back empty.
  cody({ label: 'soccer-picks', words: ['soccer'], sport: 'soccer' }),
  cody({ label: 'other picks channel', words: ['picks'], sport: null }),
];

/** "#🏈-NFL Picks!" → "nfl-picks" — the same rule as the app's ChannelFilter.normalize. */
export function normalize(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Whole-word containment on normalized names: 'nfl-picks' is in 'vip-nfl-picks', not in 'nfl-picksx'. */
export const containsWords = (hay: string, needle: string) => !!needle && !!hay && `-${hay}-`.includes(`-${needle}-`);

/** The configured channel a captured message belongs to, if any. */
export function channelFor(msg: { server: string | null; channel: string | null }, channels = DISCORD_CHANNELS): DiscordChannel | null {
  if (!msg.channel) return null;
  const c = normalize(msg.channel);
  return channels.find((ch) => ch.words.some((w) => containsWords(c, normalize(w))) && (ch.server === null || normalize(ch.server) === normalize(msg.server))) ?? null;
}

export type Attribution =
  | { kind: 'mapped'; slug: string }
  | { kind: 'guest'; hostSlug: string; guestName: string }
  | { kind: 'unmapped' };

/** Who a message's bets are filed under (see the header). `hostOverride` is pnpm discord-import --host. */
export function attributionFor(ch: DiscordChannel, author: string | null, hostOverride?: string | null): Attribution {
  const a = (author ?? '').trim();
  const mapped = Object.entries(ch.authors).find(([name]) => normalize(name) === normalize(a) && !!a);
  if (mapped) return { kind: 'mapped', slug: mapped[1] };
  const host = hostOverride ?? ch.host;
  if (host && a) return { kind: 'guest', hostSlug: host, guestName: a };
  return { kind: 'unmapped' };
}
