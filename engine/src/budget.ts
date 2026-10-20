/**
 * What the paid steps cost, how much an episode is expected to cost before it runs,
 * and which episodes fit under a run's spending cap. Pure functions — no I/O except
 * `readPastRuns`, which only reads files.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PRICE, claudeCost } from '../../supabase/functions/_shared/claude-core.ts';

export { claudeCost };

/** claude-opus-5-5, per million tokens (thinking is billed as output). Same as extract.ts. */
export const CLAUDE_PRICE = PRICE;
/** OpenAI Whisper (whisper-1), per minute of audio. */
export const WHISPER_USD_PER_MIN = 0.006;
/** Default per-run cap in USD. */
export const DEFAULT_MAX_USD = 2;
/**
 * Output/input token ratio used only when there is no past run to learn from. The
 * highest ratio seen in the October batch was 0.38 (a 43-bet Kostos show); this
 * stays above it so the estimate errs high.
 */
export const FALLBACK_OUTPUT_RATIO = 0.4;
/**
 * Input tokens per second of video, used to estimate a show that has no transcript yet
 * (it still needs Whisper) when there is no past run to learn from. The October batch
 * averaged ~4.3 (Kostos) and ~7.0 (All In Sports); this takes the higher one.
 */
export const FALLBACK_TOKENS_PER_SEC = 7;

export interface PastRun {
  videoId: string;
  slug: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationSec: number | null;
}


export const whisperCost = (durationSec: number) => (Math.ceil(durationSec / 60) * WHISPER_USD_PER_MIN);

/**
 * Read past extractions from out/*.bets.json. `slugFor` maps a video id (and its title)
 * to the handicapper slug so estimates can be per show.
 */
export function readPastRuns(outDir: URL, slugFor: (videoId: string, title: string) => string | null, durationFor: (videoId: string) => number | null): PastRun[] {
  if (!existsSync(outDir)) return [];
  const runs: PastRun[] = [];
  for (const f of readdirSync(outDir)) {
    if (!f.endsWith('.bets.json')) continue;
    try {
      const j = JSON.parse(readFileSync(new URL(f, outDir), 'utf8')) as {
        source?: { videoId?: string; title?: string };
        usage?: { input_tokens?: number; output_tokens?: number; cost_usd?: number };
      };
      const id = j.source?.videoId;
      const u = j.usage;
      if (!id || !u?.input_tokens || !u.output_tokens) continue;
      runs.push({
        videoId: id,
        slug: slugFor(id, j.source?.title ?? ''),
        inputTokens: u.input_tokens,
        outputTokens: u.output_tokens,
        costUsd: u.cost_usd ?? claudeCost(u.input_tokens, u.output_tokens),
        durationSec: durationFor(id),
      });
    } catch {
      // A half-written file is not history.
    }
  }
  return runs;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export interface Estimator {
  /** Output tokens expected for a show of this slug with this many input tokens. */
  outputTokens(slug: string, inputTokens: number): number;
  /** Input tokens expected for a show with no transcript yet, from its duration. */
  inputTokensFromDuration(slug: string, durationSec: number): number;
  /** Where the numbers came from, for the report. */
  basis(slug: string): string;
}

/**
 * Learn from past runs, per show when there are any for that show, else across all shows,
 * else fall back to the conservative constants above. Output is estimated as a ratio of
 * input (longer transcript → more bets), using the mean ratio of past runs.
 */
export function makeEstimator(past: PastRun[]): Estimator {
  const pool = (slug: string) => {
    const own = past.filter((r) => r.slug === slug);
    return own.length ? { runs: own, scope: slug } : past.length ? { runs: past, scope: 'all shows' } : null;
  };
  return {
    outputTokens(slug, inputTokens) {
      const p = pool(slug);
      const ratio = p ? mean(p.runs.map((r) => r.outputTokens / r.inputTokens)) : FALLBACK_OUTPUT_RATIO;
      return Math.round(inputTokens * ratio);
    },
    inputTokensFromDuration(slug, durationSec) {
      const p = pool(slug);
      const timed = p?.runs.filter((r) => r.durationSec && r.durationSec > 0) ?? [];
      const perSec = timed.length ? mean(timed.map((r) => r.inputTokens / r.durationSec!)) : FALLBACK_TOKENS_PER_SEC;
      return Math.round(durationSec * perSec);
    },
    basis(slug) {
      const p = pool(slug);
      return p ? `mean of ${p.runs.length} past run${p.runs.length === 1 ? '' : 's'} (${p.scope})` : 'no past runs — conservative fallback';
    },
  };
}

export interface Estimate {
  inputTokens: number;
  outputTokens: number;
  whisperUsd: number;
  claudeUsd: number;
  totalUsd: number;
}

export function estimate(e: Estimator, slug: string, opts: { inputTokens: number | null; needsWhisper: boolean; durationSec: number | null }): Estimate {
  const inputTokens = opts.inputTokens ?? e.inputTokensFromDuration(slug, opts.durationSec ?? 0);
  const outputTokens = e.outputTokens(slug, inputTokens);
  const whisperUsd = opts.needsWhisper ? whisperCost(opts.durationSec ?? 0) : 0;
  const claudeUsd = claudeCost(inputTokens, outputTokens);
  return { inputTokens, outputTokens, whisperUsd, claudeUsd, totalUsd: whisperUsd + claudeUsd };
}

/**
 * The spending guard for one run. Every paid call asks `canSpend(estimate)` first and
 * reports what it really cost with `record(actual)`. A call is refused when spending is
 * not allowed at all, or when what has been spent so far plus this call's estimate would
 * go over the cap.
 */
export class Budget {
  spent = 0;
  readonly allowSpend: boolean;
  readonly maxUsd: number;
  constructor(allowSpend: boolean, maxUsd: number) {
    if (!(maxUsd >= 0) || !Number.isFinite(maxUsd)) throw new Error(`--max-usd must be a non-negative number, got ${maxUsd}`);
    this.allowSpend = allowSpend;
    this.maxUsd = maxUsd;
  }
  check(estUsd: number): { ok: true } | { ok: false; reason: string } {
    if (!this.allowSpend) return { ok: false, reason: 'paid step — needs --spend' };
    if (this.spent + estUsd > this.maxUsd + 1e-9)
      return { ok: false, reason: `over budget: $${this.spent.toFixed(2)} spent + ~$${estUsd.toFixed(2)} > cap $${this.maxUsd.toFixed(2)}` };
    return { ok: true };
  }
  record(actualUsd: number) {
    this.spent += actualUsd;
  }
  get remaining() {
    return Math.max(0, this.maxUsd - this.spent);
  }
}

/**
 * X's share of a run: its own Budget, capped by the day's X allowance (dailyUsd less what X
 * batches already cost today) as well as by what the run has left. The run's Budget is
 * charged with what X spends afterwards.
 */
export function xBudget(run: Budget, dailyUsd: number | null, spentToday: number): Budget {
  const left = dailyUsd === null ? run.remaining : Math.min(run.remaining, Math.max(0, dailyUsd - spentToday));
  return new Budget(run.allowSpend, Math.round(left * 10000) / 10000);
}

/** The start of today in US Eastern time, as an ISO instant (the X daily cap's day). */
export function etDayStart(now: Date): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  // Midnight Eastern is 04:00 or 05:00 UTC; pick the one that falls on that Eastern date.
  for (const h of [4, 5]) {
    const t = new Date(`${day}T0${h}:00:00Z`);
    const back = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(t);
    if (back === '00') return t.toISOString();
  }
  return new Date(`${day}T05:00:00Z`).toISOString();
}

/**
 * Which pending episodes would fit under the cap, in order (oldest first, so a backlog is
 * cleared in air order). Episodes that do not fit are left for the next run rather than
 * skipped for good; a smaller later one may still fit.
 */
export function planSpend<T extends { estUsd: number }>(items: T[], maxUsd: number): { fits: T[]; deferred: T[]; totalUsd: number } {
  const fits: T[] = [];
  const deferred: T[] = [];
  let total = 0;
  for (const it of items) {
    if (total + it.estUsd <= maxUsd + 1e-9) {
      fits.push(it);
      total += it.estUsd;
    } else deferred.push(it);
  }
  return { fits, deferred, totalUsd: total };
}
