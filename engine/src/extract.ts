/**
 * Read one episode transcript and pull out every bet named on air.
 *
 *   pnpm extract <transcript.md> [--aired YYYY-MM-DD] [--host "A, B"] [--note "about the show"] [--dry-run]
 *
 * --dry-run counts tokens and prints the estimated cost without calling the model.
 * Output: engine/out/<video id>.bets.json
 *
 * The model, price, bet schema and the paid call itself live in
 * supabase/functions/_shared/claude-core.ts (shared with the x-checks Edge Function).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BET_SCHEMA, PRICE, callClaude, countInputTokens } from '../../supabase/functions/_shared/claude-core.ts';
import Anthropic from '@anthropic-ai/sdk';
import { parseJson3, parseTranscript, toPromptText } from './transcript.ts';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // Keys may come from the environment instead (GitHub Actions).
}

export { BET_SCHEMA, MODEL, PRICE, callClaude, claudeCost, countInputTokens, requestParams, type ClaudeClient, type Content } from '../../supabase/functions/_shared/claude-core.ts';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['bets'],
  properties: { bets: { type: 'array', items: BET_SCHEMA } },
} as const;

export const SYSTEM = `You read sports-betting show transcripts and extract every bet that is named, so the bets can be tracked and priced.

Rules:
- A bet is a specific wager someone says they made, are making, or recommend: a side, total, moneyline, prop, teaser or parlay. Opinions without a wager ("I like Oregon") are "lean", not "own".
- attribution: "own" = the show's host recommending or making the bet; "guest" = anyone else on the show (name them in "who"); "lean" = an opinion that stops short of a bet, from anyone.
- Never invent numbers. stated_line and stated_price come only from what was said; use null when not said. Convert spoken numbers ("three and a half" -> 3.5, "minus two and a half" -> -2.5, "plus 100-ish" -> 100).
- Spreads carry their sign from the bettor's side (dog +, favorite -). Totals and props use the plain number.
- Teasers: one bet with a leg per team, each leg's stated_line as teased; teaser_points if said or clearly implied.
- Auto-captions misspell names; use the correct spelling of real players, teams and people when you are sure.
- Teams: give full names. Work out home/away from what's said; if it isn't said, use your knowledge of the schedule and say so in notes.
- game_date: resolve "tonight", "Sunday", "Saturday" etc. against the air date.
- quote must be copied from the transcript; t is the [second] of the line it starts on. reasons are short paraphrases of why, each with the [second] it came from.
- Output one entry per bet. Do not merge different bets; do not repeat the same bet.`;

/**
 * "Other names people on these shows go by" for the prompt, from handicapper_aliases
 * (attribution aliases), so a bet from "Locky" comes back as who: "Ken Barkley". Empty when
 * there are none. The load step maps aliases to the handicapper either way; this only makes
 * the extractor name the person consistently.
 */
export function aliasNote(people: { name: string; aliases: string[] }[]): string {
  const lines = people
    .map((p) => ({ name: p.name, other: [...new Set(p.aliases.filter((a) => a.toLowerCase() !== p.name.toLowerCase()))] }))
    .filter((p) => p.other.length)
    .map((p) => `- ${p.name}: also ${p.other.map((a) => `"${a}"`).join(', ')}`);
  return lines.length ? `People who go by other names (use the full name in "who" when one of these people makes a bet):\n${lines.join('\n')}\n\n` : '';
}

/** The aliases from Supabase, grouped by person. Missing keys or a failed read: none (the prompt just goes without). */
async function readAliasPeople(): Promise<{ name: string; aliases: string[] }[]> {
  try {
    const { rest } = await import('./supabase.ts');
    const rows = await rest<{ alias: string; handicappers: { name: string } | null }[]>('GET', 'handicapper_aliases?select=alias,handicappers(name)&match=eq.attribution', undefined, '');
    const by = new Map<string, string[]>();
    for (const r of rows) if (r.handicappers) by.set(r.handicappers.name, [...(by.get(r.handicappers.name) ?? []), r.alias]);
    return [...by].map(([name, aliases]) => ({ name, aliases }));
  } catch (e) {
    console.warn(`aliases unavailable (${(e as Error).message.slice(0, 120)}) — extracting without them`);
    return [];
  }
}

async function main() {
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const aired = args[args.indexOf('--aired') + 1] && args.includes('--aired') ? args[args.indexOf('--aired') + 1] : null;
const dryRun = args.includes('--dry-run');
const host = args.includes('--host') ? args[args.indexOf('--host') + 1] : null;
// A show's own rule for the extractor (YOUTUBE_SHOWS.extractNote), e.g. what isn't a bet there.
const note = args.includes('--note') ? args[args.indexOf('--note') + 1] : null;
if (!file) {
  console.error('usage: pnpm extract <transcript.md> [--aired YYYY-MM-DD] [--dry-run]');
  process.exit(1);
}

// .md = transcript export; .json3 = YouTube auto-captions (title from episodes/captions/index.tsv).
function load(path: string) {
  if (!path.endsWith('.json3')) return parseTranscript(path);
  const videoId = path.split('/').pop()!.split('.')[0];
  const row = readFileSync(new URL('../../episodes/captions/index.tsv', import.meta.url), 'utf8')
    .split('\n').map((l) => l.split('\t')).find((c) => c[0] === videoId);
  return parseJson3(path, { videoId, title: row?.[3] ?? videoId });
}
const tr = load(file);
const transcript = toPromptText(tr);

const user = `Show: ${tr.title}
Air date: ${aired ?? 'unknown — infer from the title'}
Host(s): ${host ?? "the show's host (the person the show is named after)"}. Bets from any host count as "own".
${note ? `About this show: ${note}\n` : ''}
${aliasNote(await readAliasPeople())}Transcript (one line per segment, prefixed with its second into the video):
${transcript}`;

const client = new Anthropic();
const inputTokens = await countInputTokens(client, SYSTEM, user);
const estIn = (inputTokens / 1e6) * PRICE.input;
console.log(`${tr.lines.length} transcript lines · ${inputTokens.toLocaleString()} input tokens · ~$${estIn.toFixed(3)} input`);
if (dryRun) process.exit(0);

const res = await callClaude<{ bets: unknown[] }>(client, SYSTEM, user, SCHEMA);
const parsed = res.parsed;
const u = res.usage;
const cost = res.cost;
const report = {
  source: { title: tr.title, videoUrl: tr.videoUrl, videoId: tr.videoId, aired },
  model: res.model,
  usage: u,
  seconds: res.seconds,
  bets: parsed.bets,
};

mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
const out = new URL(`../out/${tr.videoId}.bets.json`, import.meta.url);
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`${parsed.bets.length} bets · ${u.input_tokens.toLocaleString()} in / ${u.output_tokens.toLocaleString()} out · $${cost.toFixed(4)} · ${report.seconds}s · served by ${res.model}`);
console.log(`wrote ${out.pathname}`);
}

if (import.meta.main) await main();
