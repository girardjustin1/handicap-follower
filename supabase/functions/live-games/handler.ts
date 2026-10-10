// The live-games request handler, free of Deno globals so it can be unit-tested.
//
//   POST, x-live-games-token = the Vault secret live_games_cron_token
//     body {}                                one pass of the whole board (what pg_cron sends)
//     body {"event": "<id>"}                 one pass for just this board event (backfill / test)
//     body {"event": "<id>", "force": true}  … even if it is already final here
//   no or wrong token  → 401, nothing read, nothing called
//
// One pass = supabase/functions/_shared/live-core.ts `poll` (the same code as the Mac's
// `pnpm live-games`): claim the lease, poll what's due, release. No game live or within
// 30 minutes of kickoff → no TheRundown call. Logs carry counts and data points only —
// never a key or the token.

import { poll, type Db, type Get, type PollOutcome } from "../_shared/live-core.ts";

export interface HandlerDeps {
  db: Db;
  rundown: Get;
  haveKey: () => boolean;
  /** Is this the cron token? (checked in the database: live_poll_check_token) */
  checkToken: (token: string) => Promise<boolean>;
  runId: () => string;
  log?: (msg: string, fields?: Record<string, unknown>) => void;
}

const EVENT_ID = /^[A-Za-z0-9_-]{1,100}$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function createHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? ((msg, fields) => console.log(JSON.stringify({ msg, ...fields })));
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const token = req.headers.get("x-live-games-token") ?? "";
    if (!token || token.length > 200 || !(await deps.checkToken(token))) {
      await req.body?.cancel();
      log("live-games: rejected (token)");
      return json(401, { error: "unauthorized" });
    }
    let body: { event?: unknown; force?: unknown } = {};
    try {
      const text = await req.text();
      body = text ? JSON.parse(text) : {};
    } catch {
      return json(400, { error: "bad_json" });
    }
    const only = typeof body.event === "string" ? body.event : undefined;
    if (body.event !== undefined && (!only || !EVENT_ID.test(only))) return json(400, { error: "bad_event" });
    const force = body.force === true;
    if (force && !only) return json(400, { error: "force_needs_event" });

    // Whether the TheRundown key is set — a boolean in the log, never the key.
    const key_present = deps.haveKey();
    const out: PollOutcome = await poll(deps.db, deps.rundown, { holder: "cloud", runId: deps.runId(), only, force, haveKey: key_present, log: (line) => log(`live-games: ${line}`) });
    if (!out.ran) {
      log("live-games: lease held elsewhere; skipped", { key_present, reason: out.reason });
      return json(200, { ran: false, reason: out.reason });
    }
    if ("error" in out) {
      log("live-games: pass failed", { key_present, error: out.error });
      return json(500, { ran: true, ok: false, key_present, error: out.error });
    }
    const { summary, results } = out;
    log("live-games: pass", { ...summary, ok: out.ok, key_present, games: results.map((r) => ({ matchup: r.matchup, points: r.points, new_plays: r.new_plays, copies_dropped: r.copies_dropped, event_read: r.event_read, status: r.status, ...(r.error ? { error: r.error } : {}) })) });
    return json(200, { ran: true, ok: out.ok, key_present, summary, results });
  };
}
