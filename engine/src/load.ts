/**
 * Load one episode's extracted + matched bets into Supabase.
 *
 *   pnpm load out/<video id>.bets.json [--dry-run] [--force]
 *                                     (reads out/<video id>.matched.json next to it)
 *
 * Writes episodes, moments, bet_ideas, bet_legs, idea_reasons, line_snapshots and one
 * ingest_jobs row (or, with INGEST_JOB_ID set by ingest.ts, updates that row), with the
 * secret key through PostgREST. Prints statuses and counts only — never keys.
 *
 * Re-loading an episode is an idempotent UPSERT, not a delete-and-reinsert:
 *
 *   - Each bet in the file is matched to an idea already stored for the episode by its
 *     moment `t`, its bet type and its normalized selection(s) — against the extraction as
 *     it was loaded, so an idea the owner fixed in the review queue still matches. Looser
 *     passes then pair a bet whose type or line changed (same `t`, same games) and one
 *     whose timestamp moved a little (±90 s, same selections).
 *   - A matched idea keeps its id (and its moment's and legs' ids), so takes, replies,
 *     reactions, saves, notifications and review_log entries still point at it. Its
 *     review_status, the reviewer's edits and result / graded_at are kept, unless the
 *     extraction *materially* changed (bet type, who / attribution, a selection, a stated
 *     line or price, the teaser points, the legs or their games): then the new extraction
 *     replaces the old, the idea goes back to needs_review, its grade is reset to pending,
 *     and a review_log row (actor `engine:load`) records what changed and why.
 *   - Everything else that comes from the file is brought up to date in place: team names
 *     and abbreviations, kickoff, TheRundown event / market ids, confidence, reasons,
 *     moment text. Prices are not: once a leg is priced, its line_snapshots belong to
 *     `rematch` (fixes) and `refresh-lines` (history), and a reload never adds the file's
 *     older — possibly wrongly-priced — snapshot back. Only a leg that was never priced
 *     (no snapshots, no participant) takes the file's prices, e.g. after a re-match found it.
 *   - Ideas whose bet is no longer in the file are deleted, and so are moments left with
 *     no ideas. Deleting an idea with takes, or a moment with replies / reactions, is
 *     refused (nothing is written) unless --force.
 *   - --dry-run reads Supabase and prints the plan without writing anything.
 *
 * A reload of an unchanged file writes nothing at all ("0 changes").
 *
 * The plan and the writes live in supabase/functions/_shared/load-core.ts (shared with the
 * x-checks Edge Function) and are re-exported here; this file is the CLI.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  applyInMemory, applyPlanWith, buildDesired, describePlan, diff, emptyExisting, guestIndex, nonEmpty, planChanges, planLoad, readExistingWith, validate,
  type BetsFile, type Existing, type MatchedFile, type MomentRow, type Plan,
} from '../../supabase/functions/_shared/load-core.ts';
import { rest } from './supabase.ts';

export * from '../../supabase/functions/_shared/load-core.ts';

const CAPTIONS = new URL('../../episodes/captions/', import.meta.url);

// Which seeded handicapper a YouTube channel belongs to, and who hosts it (a host's
// own picks are not "guest" picks).
export const CHANNELS: { match: RegExp; slug: string; hosts: string[] }[] = [
  { match: /kostos/i, slug: 'kostos', hosts: ['Nick Kostos'] },
  { match: /all in sports/i, slug: 'allin', hosts: ['Million Dollar Marco', 'Tony Sharp'] },
  { match: /colin cowherd|the herd/i, slug: 'cowherd', hosts: ['Colin Cowherd'] },
  { match: /deep dive/i, slug: 'drewdinsick', hosts: ['Drew Dinsick'] },
  { match: /gm shuffle/i, slug: 'abebefe', hosts: ['Femi Abebefe'] },
  { match: /dk dfs/i, slug: 'dkdfs', hosts: ['DK DFS'] },
  { match: /slop'?s locks/i, slug: 'sloprules', hosts: ['John Hyslop', 'Slop'] },
  { match: /daft previews/i, slug: 'daftpreviews', hosts: ['Daft Previews', 'Daft'] },
  { match: /calling our shot/i, slug: 'callingourshot', hosts: ['Calling Our Shot'] },
  { match: /just gridiron/i, slug: 'justgridiron', hosts: ['Peter Appel', 'Peter', 'Corbie Craig', 'Corbie', 'Adam Trigger', 'Adam', 'Just Gridiron'] },
  { match: /sportsline/i, slug: 'sportsline', hosts: ['Sia Nejad', 'Mike McClure', 'Matt Snyder', 'Snyper', 'Buckets', 'Brad Thomas', 'R.J. White', 'RJ White', 'Mackenzie Brooks', 'Larry Hartstein', 'Eric Cohen', 'Dave Richard', 'Propstarz', 'A-Max', 'A-Mags', 'Will Brinson', 'Chip Patterson', 'Mikey B', 'Meg Shapiro', 'Calvin Wetzel', 'Danny Brasco', 'Emory Hunt', 'Todd Fuhrman', 'Tom Casale', "Ally O'Neal", 'SportsLine'] },
  { match: /hold the phone/i, slug: 'holdthephone', hosts: ['Gavin', 'Gavin McHugh', 'Loops', 'Loop', 'Danny', 'Dr. Locks', 'Glue Guy', 'Hold The Phone'] },
];

export interface AliasRow { handicapper_id: string; alias: string; match: 'attribution' | 'mention' }

/** Every alias of one use (handicapper_aliases). */
export const readAliases = (match: AliasRow['match'] = 'attribution') =>
  rest<AliasRow[]>('GET', `handicapper_aliases?select=handicapper_id,alias,match&match=eq.${match}`, undefined, '');

/** Everything stored for one episode (or one X post / Discord message) — see load-core's readExistingWith. */
export const readExisting = (episodeId: string | { post: string; kind?: 'x' | 'discord' }): Promise<Existing> => readExistingWith(rest, episodeId);

/** Run a plan with the engine's secret key — see load-core's applyPlanWith. */
export const applyPlan = (p: Plan, created: { moments: string[]; ideas: string[] }, momentRow?: (m: MomentRow) => object) =>
  applyPlanWith(rest, p, created, momentRow);

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function tsv(name: string) {
  return readFileSync(new URL(name, CAPTIONS), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.split('\t'));
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  const force = args.includes('--force');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) throw new Error('usage: pnpm load out/<video id>.bets.json [--dry-run] [--force]');
  const matchedFile = file.replace(/\.bets\.json$/, '.matched.json');
  if (!existsSync(file) || !existsSync(matchedFile)) throw new Error(`need both ${file} and ${matchedFile} (run pnpm match first)`);

  const input = JSON.parse(readFileSync(file, 'utf8')) as BetsFile;
  const matched = JSON.parse(readFileSync(matchedFile, 'utf8')) as MatchedFile;
  const problems = validate(input, matched);
  if (problems.length) {
    console.error(`invalid input (${problems.length}):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }

  const videoId = input.source.videoId;
  const meta = tsv('index.tsv').find((r) => r[0] === videoId); // id, channel, upload_date, title, duration
  const start = tsv('starts.tsv').find((r) => r[0] === videoId); // id, release_timestamp, timestamp
  if (!start) throw new Error(`${videoId}: no row in episodes/captions/starts.tsv`);
  const startSec = Number(start[1] !== 'NA' ? start[1] : start[2]);
  if (!Number.isFinite(startSec)) throw new Error(`${videoId}: bad start timestamp in starts.tsv`);
  const startedAt = new Date(startSec * 1000);

  // Episodes without captions metadata came from a saved .md transcript; their title still names the show.
  const channelText = meta?.[1] ?? input.source.title;
  const channel = CHANNELS.find((c) => c.match.test(channelText));
  if (!channel) throw new Error(`${videoId}: no handicapper for channel "${channelText}"`);
  const title = meta?.[3] ?? input.source.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
  const duration = meta?.[4] && /^\d+$/.test(meta[4]) ? Number(meta[4]) : null;

  const handicappers = await rest<{ id: string; slug: string; name: string }[]>('GET', 'handicappers?select=id,slug,name', undefined, '');
  const show = handicappers.find((h) => h.slug === channel.slug);
  if (!show) throw new Error(`handicapper ${channel.slug} is not seeded`);
  // A guest who is also a handicapper we follow (Pizzola, Kanell, Abebefe) is linked by exact name,
  // or by one of their attribution aliases ("Locky" → Ken Barkley; handicapper_aliases).
  const byName = guestIndex(handicappers, await readAliases(), show.id);

  // Run by ingest.ts, the job row already exists (INGEST_JOB_ID): update it rather than adding
  // another. ingest.ts owns that row's cost (Whisper + extract), so it is not overwritten here.
  async function recordJob(job: Record<string, unknown>) {
    const id = process.env.INGEST_JOB_ID;
    if (!id) return rest('POST', 'ingest_jobs', [job]);
    const { stage, picks_found, needs_review, error } = job;
    return rest('PATCH', `ingest_jobs?id=eq.${encodeURIComponent(id)}`, { stage, picks_found, needs_review, error, external_id: videoId });
  }

  const epRow = { handicapper_id: show.id, external_id: videoId, title, video_url: input.source.videoUrl, started_at: startedAt.toISOString(), duration_sec: duration };
  const [stored] = await rest<(typeof epRow & { id: string })[]>(
    'GET', `episodes?external_id=eq.${encodeURIComponent(videoId)}&select=id,handicapper_id,external_id,title,video_url,started_at,duration_sec`, undefined, '',
  );
  const epPatch = stored ? diff(stored, epRow, ['handicapper_id', 'title', 'video_url', 'started_at', 'duration_sec']) : epRow;
  const episodeId = stored?.id ?? randomUUID();

  const existing = stored ? await readExisting(episodeId) : emptyExisting();
  const desired = buildDesired(input, matched, { handicapperId: show.id, hosts: channel.hosts, byName, startedAt });
  const plan = planLoad(existing, desired, { episodeId, force });
  const changes = planChanges(plan) + (nonEmpty(epPatch) ? 1 : 0);

  console.log(`${videoId} → ${channel.slug} · ${stored ? `stored: ${existing.ideas.length} ideas in ${existing.moments.length} moments` : 'new episode'} · file: ${desired.ideas.length} bets`);
  if (stored && nonEmpty(epPatch)) console.log(`episode: ${Object.keys(epPatch).join(', ')} updated`);
  console.log(describePlan(plan));
  if (plan.blocked.length) {
    console.error(`refused, nothing written — this would delete rows people wrote on (add --force to delete them anyway):\n  ${plan.blocked.join('\n  ')}`);
    process.exit(2);
  }
  if (dry) {
    console.log(`dry run: ${changes} change(s) planned, nothing written`);
    return;
  }

  const created = { moments: [] as string[], ideas: [] as string[] };
  try {
    if (!stored) await rest('POST', 'episodes', [{ id: episodeId, ...epRow }]);
    else if (nonEmpty(epPatch)) await rest('PATCH', `episodes?id=eq.${episodeId}`, epPatch);
    await applyPlan(plan, created);
    const after = applyInMemory(existing, plan);
    const pending = after.ideas.filter((i) => i.review_status === 'needs_review').length;
    // A reload that changed nothing leaves no trace (not even a job row), unless ingest asked.
    if (changes || process.env.INGEST_JOB_ID) {
      await recordJob({
        source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'done',
        picks_found: after.ideas.length, needs_review: pending, cost_usd: input.usage?.cost_usd ?? null, error: null,
      });
    }
    console.log(`${videoId}: ${changes} change(s) written · ${after.ideas.length} ideas (${pending} need review) · ${after.moments.length} moments`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`${videoId}: load failed — ${msg}`);
    // Undo only what this run inserted; ideas that were already stored are never deleted here.
    if (created.ideas.length) await rest('DELETE', `bet_ideas?id=in.(${created.ideas.join(',')})`).catch(() => {});
    if (created.moments.length) await rest('DELETE', `moments?id=in.(${created.moments.join(',')})`).catch(() => {});
    if (!stored) await rest('DELETE', `episodes?id=eq.${episodeId}`).catch(() => {});
    await recordJob({
      source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'failed',
      picks_found: 0, needs_review: 0, cost_usd: input.usage?.cost_usd ?? null, error: msg.slice(0, 2000),
    }).catch(() => {});
    process.exit(1);
  }
}

if (import.meta.main) await main();
