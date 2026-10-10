/**
 * The Claude extraction request — model, price, the bet schema and the paid call — shared by
 * the Mac engine (engine/src/extract.ts and x.ts re-export it) and the `x-checks` Edge Function.
 *
 * Pure TypeScript with no Node or Deno APIs and no SDK import: the caller passes in its own
 * Anthropic client (`npm:@anthropic-ai/sdk` in Deno, `@anthropic-ai/sdk` in Node, the same
 * version), which only has to have the two methods used here.
 */

export const MODEL = 'claude-opus-5-5';
// Per-million-token prices for claude-opus-5-5 (thinking is billed as output).
export const PRICE = { input: 4, output: 20 };

/** What a request of `inputTokens` in and `outputTokens` out costs, in USD. */
export const claudeCost = (inputTokens: number, outputTokens: number) =>
  (inputTokens / 1e6) * PRICE.input + (outputTokens / 1e6) * PRICE.output;

const nullable = (t: string) => ({ anyOf: [{ type: t }, { type: 'null' }] });

/** One extracted bet. x.ts reuses it for posts (with `post_id` in place of `t`). */
export const BET_SCHEMA = {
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
                sport: { type: 'string', enum: ['NFL', 'NCAAF', 'MLB', 'NBA', 'WNBA', 'NHL'] },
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
} as const;

/** A user message's content: text, or text and image blocks (the SDK's ContentBlockParam subset used here). */
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'url'; url: string } };
export type Content = string | ContentBlock[];

/** The two calls made, as the Anthropic SDK (0.133) has them. */
export interface ClaudeClient {
  messages: { countTokens(params: never): Promise<{ input_tokens: number }> };
  beta: { messages: { stream(params: never): { finalMessage(): Promise<ClaudeMessage> } } };
}
interface ClaudeMessage {
  model: string;
  stop_reason: string | null;
  stop_details?: unknown;
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null };
}

/** The request extract makes: claude-opus-5-5, effort high, structured output. */
export function requestParams(system: string, content: Content, schema: object) {
  return {
    model: MODEL,
    max_tokens: 64000,
    system,
    messages: [{ role: 'user' as const, content }],
    output_config: { effort: 'high' as const, format: { type: 'json_schema' as const, schema } },
  };
}

/**
 * Input tokens for this request (Anthropic's free token counter). With `schema`, the
 * structured-output schema is counted too (it is billed as input: ~1.5k tokens for the bet
 * schema); without it the count is what extract has always printed for transcripts.
 */
export async function countInputTokens(client: ClaudeClient, system: string, content: Content, schema?: object) {
  const count = await client.messages.countTokens({
    model: MODEL, system, messages: [{ role: 'user', content }],
    ...(schema ? { output_config: { format: { type: 'json_schema' as const, schema } } } : {}),
  } as never);
  return count.input_tokens;
}

/**
 * The paid call: streamed, with server-side fallbacks, parsed from the structured output.
 * Throws on a refusal or a truncated answer. Cost from the API's usage.
 */
export async function callClaude<T>(client: ClaudeClient, system: string, content: Content, schema: object) {
  const started = Date.now();
  const stream = client.beta.messages.stream({
    ...requestParams(system, content, schema),
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  } as never);
  const msg = await stream.finalMessage();

  if (msg.stop_reason === 'refusal') throw new Error(`Refused: ${JSON.stringify(msg.stop_details)}`);
  if (msg.stop_reason === 'max_tokens') throw new Error('Hit max_tokens before finishing — output would be truncated.');

  const text = msg.content.flatMap((b) => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('');
  const parsed = JSON.parse(text) as T;
  const u = msg.usage;
  const cost = ((u.input_tokens + (u.cache_read_input_tokens ?? 0)) / 1e6) * PRICE.input + (u.output_tokens / 1e6) * PRICE.output;
  return { parsed, model: msg.model, usage: { input_tokens: u.input_tokens, output_tokens: u.output_tokens, cost_usd: Number(cost.toFixed(4)) }, cost, seconds: Math.round((Date.now() - started) / 1000) };
}
