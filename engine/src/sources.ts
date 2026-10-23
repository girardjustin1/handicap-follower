/**
 * The channels we follow, read from Supabase `handicapper_sources`, plus a small
 * Supabase REST client for the ingest pipeline (service key, PostgREST).
 *
 * Only project onrsnvfdrmdabdfpbmfv is allowed: any other SUPABASE_URL is refused, so a
 * stray .env can never make the scheduled job write somewhere else.
 */

export const SUPABASE_PROJECT_REF = 'onrsnvfdrmdabdfpbmfv';

/**
 * How each followed show is published on YouTube. Keyed by handicapper slug.
 *   tab    which channel tab holds the full episodes (or several: a show with picks videos and live streams)
 *   hosts  who hosts it (their bets are "own", not "guest"); passed to extract --host
 *   notes  printed once per run so nobody wonders why a tab is ignored
 *   titleMatch  only videos whose title matches are ingested (a channel of opinion clips with one picks video a week)
 */
type Tab = 'streams' | 'videos';
/**
 * whisperAfterMin: transcribe a finished stream ourselves (Whisper, paid) this many minutes after
 * it ends instead of waiting for YouTube's captions. YouTube can take ~13 hours to process a
 * 3-hour live stream, so a morning show's picks used to land overnight, after its games.
 */
export const YOUTUBE_SHOWS: Record<string, { tab: Tab | Tab[]; hosts: string[]; notes?: string[]; titleMatch?: RegExp; whisperAfterMin?: number; extractNote?: string }> = {
  kostos: { tab: 'streams', hosts: ['Nick Kostos'], whisperAfterMin: 10 },
  allin: {
    tab: 'videos',
    hosts: ['Million Dollar Marco', 'Tony Sharp'],
    notes: ['Shorts exist on this channel and are skipped for now (clips of the weekly show).'],
  },
  // FOX Sports' Herd channel posts a clip most days; the bets are the Friday "Blazin' 5" (five NFL picks ATS).
  cowherd: {
    tab: 'videos',
    hosts: ['Colin Cowherd'],
    titleMatch: /blazin['’]?g?\s*(5|five)\b|\bNFL Week \d+ Predictions\b/i,
    notes: ['Only the weekly Blazin\' 5 videos are ingested; the rest of The Herd is opinion clips.'],
  },
  // Drew Dinsick and Andy Molitor's weekly NFL preview (live, ~2 hours). The short "2nd Half Bets"
  // streams are skipped: ROAR can't grade second-half bets yet.
  drewdinsick: {
    tab: 'streams',
    hosts: ['Drew Dinsick'],
    titleMatch: /^(?!.*\b(2nd|second)[- ]half\b)/i,
    notes: ['Deep Dive\'s "2nd Half Bets" streams are skipped (second-half bets can\'t be graded yet).'],
  },
  // John Hyslop ("Slop"), Slop's Locks: every video is a picks video (SGPs, parlays, "Play of
  // the Century"). His X posts (@sloprules) are read too.
  sloprules: { tab: 'videos', hosts: ['John Hyslop', 'Slop'] },
  // Just Gridiron: Peter Appel with professional bettors Corbie Craig and Adam Trigger, credited as
  // one capper. Every video is a picks video (NFL every-game best bets, ATTD picks, TNF/MNF, college).
  // Calling Our Shot (222K subscribers): a daily betting show, credited as one capper. Picks
  // videos only (NBA daily picks, NFL weekly/game picks, props, parlays); talk episodes skipped.
  callingourshot: {
    tab: 'videos',
    hosts: ['Calling Our Shot'],
    titleMatch: /\bpicks\b|\bprops?\b|\bparlays?\b|\bbest bets?\b/i,
    extractNote: 'Everyone who gives picks on this show is a Calling Our Shot host: credit every pick to the show (attribution own, who "Calling Our Shot"), never as a guest.',
    notes: ['Calling Our Shot: only picks videos (picks, props, parlays); talk episodes are skipped.'],
  },
  justgridiron: { tab: 'videos', hosts: ['Peter Appel', 'Peter', 'Corbie Craig', 'Corbie', 'Adam Trigger', 'Adam', 'Just Gridiron'] },
  // Daft Previews (Sydney): daily NBA player-prop videos, NFL game and weekly picks, WNBA picks
  // and parlays, on Videos. Interviews and betting talks ("I Asked a $500K Sports Bettor…",
  // "Why Your Parlays Always Lose…") have no picks and are skipped. His X posts are read too.
  daftpreviews: {
    tab: 'videos',
    hosts: ['Daft Previews', 'Daft'],
    titleMatch: /\bpicks\b|\bprop bets?\b|\bbest bets\b|until you see this/i,
    notes: ['Daft Previews: only picks videos (props, game picks, parlays); interviews and talks are skipped.'],
  },
  // DK DFS (DraftKings daily fantasy, sold on OddsShopper): mostly DFS lineup plays, which aren't
  // bets. Only the real wagers the host names (a prop he took, a side) are extracted.
  dkdfs: {
    tab: 'videos',
    hosts: ['DK DFS'],
    titleMatch: /\bdfs picks\b/i,
    extractNote: 'This is a daily-fantasy (DFS) show. Lineup plays, salaries, values, stacks, ownership and "I like X at $6,500" are not bets: skip them entirely, not even as leans. Extract only real sports bets the host says he placed or recommends (a player prop at a line, a spread, a total, a moneyline).',
    notes: ['DK DFS: DFS lineup plays are skipped; only real bets the host names are extracted.'],
  },
  // SportsLine (CBS Sports): one capper for the network's hosts.
  // The network's regulars who rotate through (Will Brinson, Chip Patterson, A-Max…) count as
  // hosts too (owner, 2026-10-20); a capper with their own ROAR profile is credited to themselves. Three picks shows from Streams:
  // the daily Early Edge, the weekly "NFL Picks: Bets for Every Week N Game" and NFL Player
  // Props. Golf and other one-offs (The Early Wedge) are skipped.
  sportsline: {
    tab: 'streams',
    hosts: ['Sia Nejad', 'Mike McClure', 'Matt Snyder', 'Snyper', 'Buckets', 'Brad Thomas', 'R.J. White', 'RJ White', 'Mackenzie Brooks', 'Larry Hartstein', 'Eric Cohen', 'Dave Richard', 'Propstarz', 'A-Max', 'A-Mags', 'Will Brinson', 'Chip Patterson', 'Mikey B', 'Meg Shapiro', 'Calvin Wetzel', 'Danny Brasco', 'Emory Hunt', 'Todd Fuhrman', 'Tom Casale', "Ally O'Neal", 'SportsLine'],
    titleMatch: /\bearly edge\b|\bnfl picks\b|\bplayer props\b|\bpicks and predictions\b/i,
    // Early Edge streams at 10 AM ET; transcribed 10 minutes after it ends rather than waiting
    // hours for YouTube's captions (owner, 2026-10-20: ~$0.20 a show).
    whisperAfterMin: 10,
    notes: ['SportsLine: only Early Edge, NFL Picks (every game) and NFL Player Props streams; other shows are skipped.'],
  },
  // Gavin McHugh, Loops ("Dr. Locks") and Danny ("Glue Guy"), credited as one capper: the show.
  // Picks episodes on Videos (Monday picks, TNF, college, Saturday best bets, MNF) and the
  // Sunday live call-in on Streams; callers' picks are guest picks. Clips without picks skipped.
  // The panel is credited per person since 2026-10-23 (owner, after an audit found one show record
  // holding both sides of 31 games): Gavin McHugh, Keyshawn Johnson, Danny and Loops each have a
  // capper, so the only "host" is the show itself and every named pick is that person's guest pick.
  holdthephone: {
    tab: ['videos', 'streams'],
    hosts: ['Hold The Phone'],
    extractNote: 'This is a panel show. Name WHO said each pick using these exact names: "Gavin McHugh" (the main host; also called Gavin or Gavo), "Keyshawn Johnson" (the former NFL receiver on the Monday panel; auto-captions may write Keshan, Keyshawn or Kean), "Danny (Hold The Phone)" (a co-host, called Danny; also Glue Guy) and "Loops (Hold The Phone)" (a co-host, called Loops or Dr. Locks). Each of them is a guest pick under that exact name, never the show\'s own. Work out who is talking from who was just asked, who is addressed, and self-references; ">>" marks a change of speaker. Sunday LIVE callers are guests under the name they give. If you cannot tell who said a pick, still extract it with who "Hold The Phone" and confidence at most 0.5.',
    titleMatch: /\bbest bets\b|\bbetting picks\b/i,
    notes: ['Hold The Phone: only picks episodes (Best Bets / Betting Picks) from Videos and Streams; other clips are skipped.'],
  },
  // Femi Abebefe and Marty Hurney: a Thursday "Preview" (the picks) and a Monday "Takeaways" recap.
  abebefe: {
    tab: 'videos',
    hosts: ['Femi Abebefe'],
    titleMatch: /\b(preview|best bets)\b/i,
    notes: ['Only The GM Shuffle\'s preview / best-bets episodes are ingested; the Monday takeaways and Shorts are skipped.'],
  },
};

export interface Source {
  slug: string;
  name: string;
  handicapperId: string;
  kind: 'youtube' | 'x';
  label: string;
  url: string;
}

export interface YoutubeSource extends Source {
  kind: 'youtube';
  /** e.g. https://www.youtube.com/@TheKostos/streams */
  listUrl: string;
  /** Every tab the show is followed on (listUrl is the first). */
  listUrls: string[];
  hosts: string[];
  notes: string[];
  titleMatch: RegExp | null;
  /** See YOUTUBE_SHOWS; null = wait for YouTube's captions (CAPTION_GRACE_HOURS). */
  whisperAfterMin: number | null;
  /** A rule for the extractor about this show (YOUTUBE_SHOWS.extractNote), or null. */
  extractNote: string | null;
}

/** Channel-root URL → the tab that lists full episodes. Unknown shows default to /videos. */
export function youtubeSource(s: Source): YoutubeSource {
  const show = YOUTUBE_SHOWS[s.slug];
  const root = s.url.replace(/\/+$/, '').replace(/\/(streams|videos|shorts|featured)$/, '');
  return {
    ...s,
    kind: 'youtube',
    listUrl: `${root}/${[show?.tab ?? 'videos'].flat()[0]}`,
    listUrls: [show?.tab ?? 'videos'].flat().map((t) => `${root}/${t}`),
    hosts: show?.hosts ?? [s.name],
    notes: show?.notes ?? [],
    titleMatch: show?.titleMatch ?? null,
    whisperAfterMin: show?.whisperAfterMin ?? null,
    extractNote: show?.extractNote ?? null,
  };
}

/** Is this video one we follow on its channel? Shows without a titleMatch take every video. */
export const wantsTitle = (s: Pick<YoutubeSource, 'titleMatch'>, title: string) => !s.titleMatch || s.titleMatch.test(title);

/** "@TheKostos" from https://www.youtube.com/@TheKostos — used to match a video to its channel. */
export const channelHandle = (url: string) => url.match(/youtube\.com\/(@[\w.-]+)/i)?.[1]?.toLowerCase() ?? null;

// ---------------------------------------------------------------------------
// Supabase REST
// ---------------------------------------------------------------------------

export class RestError extends Error {}

export class Supabase {
  readonly base: string;
  readonly #key: string;
  constructor(url: string | undefined, key: string | undefined) {
    if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
    this.base = url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
    const ref = new URL(this.base).hostname.split('.')[0];
    if (ref !== SUPABASE_PROJECT_REF) throw new Error(`refusing Supabase project "${ref}" — ingest only writes to ${SUPABASE_PROJECT_REF}`);
    this.#key = key;
  }
  async rest<T = unknown>(method: string, path: string, body?: unknown, prefer = 'return=minimal'): Promise<T> {
    const headers: Record<string, string> = { apikey: this.#key, 'Content-Type': 'application/json', Prefer: prefer };
    if (this.#key.startsWith('eyJ')) headers.Authorization = `Bearer ${this.#key}`;
    const res = await fetch(`${this.base}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    // The path and status are safe to print; the key never is.
    if (!res.ok) throw new RestError(`${method} ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 500)}`);
    return (text ? JSON.parse(text) : null) as T;
  }
  get<T>(path: string) {
    return this.rest<T>('GET', path, undefined, '');
  }
}

export async function readSources(sb: Supabase): Promise<Source[]> {
  const rows = await sb.get<{ kind: 'youtube' | 'x'; label: string; url: string; handicapper_id: string; handicappers: { slug: string; name: string } | null }[]>(
    'handicapper_sources?select=kind,label,url,handicapper_id,handicappers(slug,name)&order=kind',
  );
  return rows.map((r) => ({
    slug: r.handicappers?.slug ?? '?',
    name: r.handicappers?.name ?? r.label,
    handicapperId: r.handicapper_id,
    kind: r.kind,
    label: r.label,
    url: r.url,
  }));
}
