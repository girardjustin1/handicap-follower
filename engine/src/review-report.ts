/**
 * How the review queue is going, from the owner's own decisions (review_log), so the automatic
 * rule (publish at confidence ≥ 0.75, queue the rest) can be checked against real judgment.
 *
 *   pnpm review-report              write out/review-report-<date>.md and print it
 *   pnpm review-report --days 7     only decisions from the last 7 days (default: all)
 *   pnpm review-report --days 7 --save   also store it for the app (review_reports, admin-only)
 *
 * Counts only decisions made one by one in the app: the engine's own actions (engine:*) and the
 * bulk rule actions (notes starting "Bulk confirm", "Owner rule", "Owner 2026-10-20", after any
 * reason tag) would only teach the rules back. Reject
 * reasons come from the note's "[reason:<key>]" tag (web/src/domain/rejectReasons.ts).
 * Everything here is counted, nothing estimated. Read-only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { REJECT_REASONS, reasonOf, type RejectReason } from '../../web/src/domain/rejectReasons.ts';
import type { ReviewReport } from '../../web/src/domain/reviewReport.ts';
import { rest, selectAll } from './supabase.ts';

interface Log { idea_id: string; actor_id: string; action: string; note: string | null; created_at: string }
interface Idea { id: string; extraction_confidence: number | null; match_status: string; bet_type: string; attribution: string; handicapper_id: string; name?: string }

const BULK = /^(Bulk confirm|Owner rule|Owner 2026-10-20)/;
export const BANDS: [number, number, string][] = [[0, 0.5, '< 0.50'], [0.5, 0.6, '0.50–0.59'], [0.6, 0.7, '0.60–0.69'], [0.7, 0.75, '0.70–0.74'], [0.75, 1.01, '0.75+']];
/** A band where at least this share of your decisions were confirms, over at least MIN_N, is flagged. */
export const AUTO_SHARE = 0.9;
export const MIN_N = 10;

export interface Decision { action: 'confirm' | 'reject'; confidence: number | null; capper: string; matched: boolean; reason: string | null }

/** The last decision per idea (an undo leaves the one before it), confirm or reject only. */
export function decisions(logs: Log[], ideas: Map<string, Idea>): Decision[] {
  const last = new Map<string, Log>();
  for (const l of [...logs].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    // The engine's own actions (engine:load, engine:dedupe) and the bulk rule actions aren't yours.
    if (l.actor_id.startsWith('engine:') || BULK.test(reasonOf(l.note).note)) continue;
    if (l.action === 'undo') { last.delete(l.idea_id); continue; }
    if (l.action === 'confirm' || l.action === 'reject' || l.action === 'edit') last.set(l.idea_id, l);
  }
  const out: Decision[] = [];
  for (const l of last.values()) {
    const i = ideas.get(l.idea_id);
    if (!i || i.attribution === 'lean') continue;
    out.push({
      action: l.action === 'reject' ? 'reject' : 'confirm',
      confidence: i.extraction_confidence,
      capper: i.name ?? '?',
      matched: i.match_status === 'matched',
      reason: l.action === 'reject' ? reasonOf(l.note).reason : null,
    });
  }
  return out;
}

const pct = (a: number, n: number) => (n ? `${Math.round((a / n) * 100)}%` : '—');

/** The report as the app shows it (domain/reviewReport.ts): the same counts as `report`. */
export function summarize(ds: Decision[], week: string): ReviewReport {
  const top = (rej: Decision[]) => (Object.entries(rej.reduce<Record<string, number>>((m, d) => (d.reason ? { ...m, [d.reason]: (m[d.reason] ?? 0) + 1 } : m), {})).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) as RejectReason | null;
  const bands = BANDS.filter(([, hi]) => hi <= 0.75).map(([lo, hi, label]) => {
    const b = ds.filter((d) => d.confidence !== null && d.confidence >= lo && d.confidence < hi);
    return { label, decisions: b.length, confirmed: b.filter((d) => d.action === 'confirm').length };
  });
  const rejects = ds.filter((d) => d.action === 'reject');
  const reasons: ReviewReport['reasons'] = {};
  for (const d of rejects) reasons[d.reason ?? 'none'] = (reasons[d.reason ?? 'none'] ?? 0) + 1;
  return {
    week,
    confirmed: ds.length - rejects.length,
    rejected: rejects.length,
    bands,
    cappers: [...new Set(ds.map((d) => d.capper))].map((name) => {
      const c = ds.filter((d) => d.capper === name);
      const rej = c.filter((d) => d.action === 'reject');
      return { name, confirmed: c.length - rej.length, rejected: rej.length, topReason: top(rej) };
    }).sort((a, b) => b.confirmed + b.rejected - (a.confirmed + a.rejected)),
    reasons,
    suggestions: bands.filter((b) => b.decisions >= MIN_N && b.confirmed / b.decisions >= AUTO_SHARE).map((b) => `${b.label}: you kept ${b.confirmed} of ${b.decisions}, so this band could publish on its own.`),
  };
}

export function report(ds: Decision[], label: string): string {
  const lines = [`# Review report · ${label}`, '', `${ds.length} decisions you made one by one (bulk rule actions left out): ${ds.filter((d) => d.action === 'confirm').length} confirmed, ${ds.filter((d) => d.action === 'reject').length} rejected.`, ''];
  lines.push('## By the engine’s confidence', '', '| Confidence | Decisions | Confirmed |', '|---|---|---|');
  const flagged: string[] = [];
  for (const [lo, hi, name] of BANDS) {
    const b = ds.filter((d) => d.confidence !== null && d.confidence >= lo && d.confidence < hi);
    const c = b.filter((d) => d.action === 'confirm').length;
    lines.push(`| ${name} | ${b.length} | ${pct(c, b.length)} |`);
    if (hi <= 0.75 && b.length >= MIN_N && c / b.length >= AUTO_SHARE) flagged.push(`${name}: you confirmed ${c} of ${b.length}`);
  }
  lines.push('', '## By capper', '', '| Capper | Confirmed | Rejected | Top reject reason |', '|---|---|---|---|');
  const cappers = [...new Set(ds.map((d) => d.capper))].sort();
  for (const name of cappers) {
    const c = ds.filter((d) => d.capper === name);
    const rej = c.filter((d) => d.action === 'reject');
    const top = Object.entries(rej.reduce<Record<string, number>>((m, d) => ({ ...m, [d.reason ?? 'none given']: (m[d.reason ?? 'none given'] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0];
    lines.push(`| ${name} | ${c.length - rej.length} | ${rej.length} | ${top ? `${REJECT_REASONS.find((r) => r.key === top[0])?.label ?? top[0]} (${top[1]})` : '—'} |`);
  }
  const rejects = ds.filter((d) => d.action === 'reject');
  lines.push('', '## Why you rejected', '');
  for (const r of REJECT_REASONS) lines.push(`- ${r.label}: ${rejects.filter((d) => d.reason === r.key).length}`);
  lines.push(`- No reason given: ${rejects.filter((d) => d.reason === null).length}`);
  lines.push('', '## What it suggests', '');
  if (flagged.length) for (const f of flagged) lines.push(`- ${f} (≥ ${AUTO_SHARE * 100}% over ${MIN_N}+ decisions): this band could publish on its own.`);
  else lines.push(`- Not enough decisions yet to suggest a change (a band needs ${MIN_N}+ decisions, ≥ ${AUTO_SHARE * 100}% of them confirms).`);
  return lines.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const days = args.includes('--days') ? Number(args[args.indexOf('--days') + 1]) : null;
  const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
  const logs = await selectAll<Log>(`review_log?select=idea_id,actor_id,action,note,created_at${since ? `&created_at=gte.${since}` : ''}&order=id`);
  const ids = [...new Set(logs.map((l) => l.idea_id))];
  const ideas = new Map<string, Idea>();
  for (let k = 0; k < ids.length; k += 150) {
    for (const i of await selectAll<Idea>(`bet_ideas?select=id,extraction_confidence,match_status,bet_type,attribution,handicapper_id&id=in.(${ids.slice(k, k + 150).join(',')})`)) ideas.set(i.id, i);
  }
  const names = new Map((await selectAll<{ id: string; name: string }>('handicappers?select=id,name')).map((h) => [h.id, h.name]));
  for (const i of ideas.values()) i.name = names.get(i.handicapper_id);
  const today = new Date().toISOString().slice(0, 10);
  const ds = decisions(logs, ideas);
  const md = report(ds, days ? `last ${days} days, to ${today}` : `all time, to ${today}`);
  if (args.includes('--save')) {
    const start = new Date(Date.now() - (days ?? 7) * 86_400_000);
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
    const week = `${fmt(start)} – ${fmt(new Date())}`;
    await rest('POST', 'review_reports?on_conflict=week_start', [{ week_start: start.toISOString().slice(0, 10), report: summarize(ds, week) }], 'resolution=merge-duplicates,return=minimal');
    console.error(`saved review_reports ${start.toISOString().slice(0, 10)} (${week})`);
  }
  mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../out/review-report-${today}.md`, import.meta.url), md);
  console.log(md);
}
