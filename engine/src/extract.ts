/**
 * Read one episode transcript and pull out every bet named on air.
 *
 *   pnpm extract <transcript.md> [--aired YYYY-MM-DD] [--dry-run]
 *
 * --dry-run counts tokens and prints the estimated cost without calling the model.
 * Output: engine/out/<video id>.bets.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { parseJson3, parseTranscript, toPromptText } from './transcript.ts';

process.loadEnvFile(new URL('../../.env', import.meta.url));

const MODEL = 'claude-opus-5-5';
// Per-million-token prices for claude-opus-5-5 (thinking is billed as output).
const PRICE = { input: 4, output: 20 };

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const aired = args[args.indexOf('--aired') + 1] && args.includes('--aired') ? args[args.indexOf('--aired') + 1] : null;
const dryRun = args.includes('--dry-run');
const host = args.includes('--host') ? args[args.indexOf('--host') + 1] : null;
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

const nullable = (t: string) => ({ anyOf: [{ type: t }, { type: 'null' }] });

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['bets'],
  properties: {
    bets: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['who', 'attribution', 'bet_type', 'legs', 'teaser_points', 'stated_price', 'quote', 't', 'reasons', 'confidence', 'notes'],
        properties: {
          who: { type: 'string', description: 'Person who named the bet, e.g. "Nick Kostos" or a guest.' },
          attribution: { type: 'string', enum: ['own', 'guest', 'lean'] },
          bet_type: { type: 'string', enum: ['spread', 'moneyline', 'total', 'player_prop', 'anytime_td', 'teaser', 'parlay'] },
          legs: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['sport', 'away', 'home', 'game_date', 'selection', 'stated_line'],
              properties: {
                sport: { type: 'string', enum: ['NFL', 'NCAAF', 'MLB', 'NBA', 'NHL'] },
                away: { type: 'string', description: 'Away team full name, e.g. "Baltimore Ravens".' },
                home: { type: 'string', description: 'Home team full name.' },
                game_date: { type: 'string', description: 'YYYY-MM-DD the game is played, from the show context.' },
                selection: { type: 'string', description: 'The bet as a bettor would write it, e.g. "Ravens +3.5" or "Jake Ferguson Over 27.5 Receiving Yards".' },
                stated_line: nullable('number'),
              },
            },
          },
          teaser_points: nullable('number'),
          stated_price: { ...nullable('integer'), description: 'American odds if said on air, else null.' },
          quote: { type: 'string', description: 'Verbatim words from the transcript where the bet is named (at most ~300 characters).' },
          t: { type: 'integer', description: 'The [second] of the transcript line where the bet is named.' },
          reasons: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['text', 't'],
              properties: { text: { type: 'string' }, t: nullable('integer') },
            },
          },
          confidence: { type: 'number', description: '0-1: how sure you are this is a real bet with these exact terms.' },
          notes: { type: 'string', description: 'Anything a reviewer should know (ambiguities, guesses). Empty if none.' },
        },
      },
    },
  },
} as const;

const SYSTEM = `You read sports-betting show transcripts and extract every bet that is named, so the bets can be tracked and priced.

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

const user = `Show: ${tr.title}
Air date: ${aired ?? 'unknown — infer from the title'}
Host(s): ${host ?? "the show's host (the person the show is named after)"}. Bets from any host count as "own".

Transcript (one line per segment, prefixed with its second into the video):
${transcript}`;

const client = new Anthropic();
const params = {
  model: MODEL,
  max_tokens: 64000,
  system: SYSTEM,
  messages: [{ role: 'user' as const, content: user }],
  output_config: { effort: 'high' as const, format: { type: 'json_schema' as const, schema: SCHEMA } },
};

const count = await client.messages.countTokens({ model: MODEL, system: SYSTEM, messages: params.messages });
const estIn = (count.input_tokens / 1e6) * PRICE.input;
console.log(`${tr.lines.length} transcript lines · ${count.input_tokens.toLocaleString()} input tokens · ~$${estIn.toFixed(3)} input`);
if (dryRun) process.exit(0);

const started = Date.now();
const stream = client.beta.messages.stream({
  ...params,
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
});
const msg = await stream.finalMessage();

if (msg.stop_reason === 'refusal') throw new Error(`Refused: ${JSON.stringify(msg.stop_details)}`);
if (msg.stop_reason === 'max_tokens') throw new Error('Hit max_tokens before finishing — output would be truncated.');

const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
const parsed = JSON.parse(text) as { bets: unknown[] };

const u = msg.usage;
const cost = ((u.input_tokens + (u.cache_read_input_tokens ?? 0)) / 1e6) * PRICE.input + (u.output_tokens / 1e6) * PRICE.output;
const report = {
  source: { title: tr.title, videoUrl: tr.videoUrl, videoId: tr.videoId, aired },
  model: msg.model,
  usage: { input_tokens: u.input_tokens, output_tokens: u.output_tokens, cost_usd: Number(cost.toFixed(4)) },
  seconds: Math.round((Date.now() - started) / 1000),
  bets: parsed.bets,
};

mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
const out = new URL(`../out/${tr.videoId}.bets.json`, import.meta.url);
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`${parsed.bets.length} bets · ${u.input_tokens.toLocaleString()} in / ${u.output_tokens.toLocaleString()} out · $${cost.toFixed(4)} · ${report.seconds}s · served by ${msg.model}`);
console.log(`wrote ${out.pathname}`);
