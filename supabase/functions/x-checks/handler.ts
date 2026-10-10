// The x-checks request handler, free of Deno globals so it can be unit-tested.
//
//   POST, x-x-checks-token = the Vault secret x_checks_cron_token
//     body {}                                   what pg_cron sends (every 15 min at :03/:18/:33/:48):
//                                               each cloud account due in this ET slot gets a pass;
//                                               the others a tick (lease + heartbeat, no X call).
//                                               Then Web Push for unsent Inbox rows, if a pass ran.
//     body {"dry_run": true}                    a dry pass now for every cloud account (or "slug"):
//                                               reads X and counts tokens (free) — no Claude call,
//                                               no TheRundown call, no write. Answered inline.
//     body {"slug": "codybrown", "force": true} a real pass now, due or not
//     "wait": true                              answer when the work is done (else 202 at once and
//                                               the work runs in the background: the request idle
//                                               timeout is 150 s, a pass can take longer)
//   no or wrong token  → 401, nothing read, nothing called
//
// The pass is supabase/functions/_shared/x-check.ts `xCheckPass` (the same code the Mac runs
// when the cloud is quiet). Logs carry counts, dollars, data points and key_present booleans —
// never a key or the token.

import { CLOUD_X_ACCOUNTS, dueAccounts, slotOf, fmtMinutes, xCheckTick, type PassSummary } from "../_shared/x-check.ts";
import type { Db } from "../_shared/db.ts";

export interface KeysPresent {
  x: boolean;
  anthropic: boolean;
  rundown: boolean;
  /** VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT all set. */
  vapid: boolean;
}

export interface HandlerDeps {
  db: Db;
  /** Is this the cron token? (checked in the database: x_check_check_token) */
  checkToken: (token: string) => Promise<boolean>;
  keys: () => KeysPresent;
  /** One pass (index.ts wires xCheckPass with the real clients). */
  pass: (slug: string, opts: { dry: boolean; runId: string }) => Promise<PassSummary>;
  /** Web Push for unsent rows; resolves to a summary (or why it was skipped). */
  push: (opts: { dry: boolean }) => Promise<Record<string, unknown>>;
  now: () => Date;
  runId: () => string;
  /** Keep the worker alive for background work (EdgeRuntime.waitUntil). */
  background: (p: Promise<unknown>) => void;
  log?: (msg: string, fields?: Record<string, unknown>) => void;
}

const SLUG = /^[a-z0-9_-]{1,40}$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function createHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? ((msg, fields) => console.log(JSON.stringify({ msg, ...fields })));
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const token = req.headers.get("x-x-checks-token") ?? "";
    if (!token || token.length > 200 || !(await deps.checkToken(token))) {
      await req.body?.cancel();
      log("x-checks: rejected (token)");
      return json(401, { error: "unauthorized" });
    }
    let body: { dry_run?: unknown; slug?: unknown; force?: unknown; wait?: unknown } = {};
    try {
      const text = await req.text();
      body = text ? JSON.parse(text) : {};
    } catch {
      return json(400, { error: "bad_json" });
    }
    if (body === null || typeof body !== "object") return json(400, { error: "bad_json" });
    const dry = body.dry_run === true;
    const force = body.force === true;
    const wait = body.wait === true || dry;
    const slug = typeof body.slug === "string" ? body.slug : undefined;
    if (body.slug !== undefined && (!slug || !SLUG.test(slug) || !CLOUD_X_ACCOUNTS.includes(slug))) return json(400, { error: "unknown_slug" });
    if (force && !slug) return json(400, { error: "force_needs_slug" });
    if (force && dry) return json(400, { error: "force_or_dry_run" });

    // Which keys are set — booleans in the log, never the keys.
    const key_present = deps.keys();
    const now = deps.now();
    const slot = fmtMinutes(slotOf(now));
    const due = dry || force ? (slug ? [slug] : CLOUD_X_ACCOUNTS) : dueAccounts(now).filter((s) => !slug || s === slug);
    const idle = dry || force ? [] : CLOUD_X_ACCOUNTS.filter((s) => !due.includes(s) && (!slug || s === slug));
    const runId = deps.runId();

    const work = async () => {
      const passes: PassSummary[] = [];
      const ticks: Record<string, unknown>[] = [];
      // Without the X, Anthropic and TheRundown keys the cloud can't cover an account: say so
      // (failing_since), and the Mac's backup keeps checking it.
      const canWork = key_present.x && key_present.anthropic && key_present.rundown;
      for (const s of idle) {
        try {
          ticks.push({ slug: s, ...(await xCheckTick(deps.db, s, runId, canWork ? null : false)) });
        } catch (e) {
          ticks.push({ slug: s, error: (e as Error).message.slice(0, 200) });
        }
      }
      for (const s of due) passes.push(await deps.pass(s, { dry, runId }));
      let push: Record<string, unknown> | null = null;
      if (due.length) {
        try {
          push = await deps.push({ dry });
        } catch (e) {
          push = { error: (e as Error).message.slice(0, 300) };
        }
      }
      const out = { run_id: runId, slot_et: slot, dry, key_present, passes, ticks, push };
      log("x-checks: done", {
        run_id: runId, slot_et: slot, dry, key_present, ticks,
        passes: passes.map((p) => ({ slug: p.slug, ran: p.ran, covering: p.covering, read: p.read, fresh: p.fresh, extracted: p.extracted, bets: p.bets, ideas: p.loaded_ideas, alerts: p.alerts, claude_usd: Number(p.claude_usd.toFixed(4)), rundown_points: p.rundown_points, skipped: p.skipped, errors: p.errors })),
        push,
      });
      return out;
    };

    log("x-checks: start", { run_id: runId, slot_et: slot, dry, force, due, idle, key_present });
    if (wait) return json(200, await work());
    deps.background(work().catch((e) => log("x-checks: failed", { run_id: runId, error: String((e as Error).message).slice(0, 300) })));
    return json(202, { accepted: true, run_id: runId, slot_et: slot, due, idle, key_present });
  };
}
