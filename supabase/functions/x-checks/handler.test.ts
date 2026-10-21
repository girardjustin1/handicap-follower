// deno test supabase/functions/x-checks — the handler's auth, request rules and routing (due →
// pass, not due → tick, push only after a pass, background vs inline), with fakes. The pass
// itself is tested in engine/src/x-checks.test.ts against a fake PostgREST.
import { createHandler, type HandlerDeps, type KeysPresent } from "./handler.ts";
import type { Db } from "../_shared/db.ts";
import type { PassSummary } from "../_shared/x-check.ts";

function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

const ALL: KeysPresent = { x: true, anthropic: true, rundown: true, vapid: true };
const summary = (slug: string, dry: boolean): PassSummary => ({
  slug, holder: "cloud", dry, ran: true, covering: true, read: 0, fresh: 0, extracted: 0, bets: 0, loaded_ideas: 0, confirmed: 0, needs_review: 0,
  alerts: 0, repeats: 0, x_calls: 1, claude_usd: 0, rundown_points: 0, cursor_from: "1", cursor_to: "1", skipped: [], errors: [],
});

function deps(over: Partial<HandlerDeps> = {}, at = "2026-10-10T12:33:04Z") {
  const calls: string[] = [];
  const passes: string[] = [];
  const pushes: boolean[] = [];
  const background: Promise<unknown>[] = [];
  const logs: string[] = [];
  const db: Db = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    calls.push(`${method} ${path.split("?")[0]}${body && (body as { p_covering?: unknown }).p_covering !== undefined ? ` covering=${(body as { p_covering: unknown }).p_covering}` : ""}`);
    if (path === "rpc/x_check_claim") return { claimed: true, holder: "cloud", lease_until: null } as T;
    return null as T;
  };
  const d: HandlerDeps = {
    db,
    checkToken: async (t) => t === "good",
    keys: () => ALL,
    pass: async (slug, { dry }) => {
      passes.push(`${slug}${dry ? " (dry)" : ""}`);
      return summary(slug, dry);
    },
    push: async ({ dry }) => {
      pushes.push(dry);
      return { sent: 0 };
    },
    now: () => new Date(at),
    runId: () => "run-1",
    background: (p) => void background.push(p),
    log: (msg, fields) => logs.push(`${msg} ${JSON.stringify(fields ?? {})}`),
    ...over,
  };
  return { handler: createHandler(d), calls, passes, pushes, background, logs };
}
const post = (body: string, token?: string) =>
  new Request("http://x/x-checks", { method: "POST", body, headers: token ? { "x-x-checks-token": token } : {} });

Deno.test("no or wrong token: 401, nothing read, nothing called", async () => {
  const { handler, calls, passes } = deps();
  eq((await handler(post("{}"))).status, 401);
  eq((await handler(post("{}", "bad"))).status, 401);
  eq([calls, passes], [[], []]);
});

Deno.test("only POST", async () => {
  const { handler } = deps();
  eq((await handler(new Request("http://x/x-checks"))).status, 405);
});

Deno.test("bad bodies are refused before anything runs", async () => {
  const { handler, calls, passes } = deps();
  eq((await handler(post("{", "good"))).status, 400);
  eq((await handler(post('{"slug": "kostos"}', "good"))).status, 400, "Kostos stays on the Mac");
  eq((await handler(post('{"slug": "../x"}', "good"))).status, 400);
  eq((await handler(post('{"force": true}', "good"))).status, 400);
  eq((await handler(post('{"slug": "codybrown", "force": true, "dry_run": true}', "good"))).status, 400);
  eq((await handler(post("null", "good"))).status, 400);
  eq([calls, passes], [[], []]);
});

Deno.test("cron at 08:33 ET (EDT): Cody is due — a pass in the background, then push; 202 at once", async () => {
  const { handler, passes, pushes, background, calls } = deps();
  const res = await handler(post("{}", "good"));
  eq(res.status, 202);
  const body = await res.json();
  eq([body.slot_et, body.due, body.idle], ["08:33", ["codybrown"], []]);
  eq(background.length, 1, "the pass runs in the background (EdgeRuntime.waitUntil)");
  await Promise.all(background);
  eq([passes, pushes, calls], [["codybrown"], [false], []]);
});

Deno.test("cron at 08:18 ET: not due — a tick (lease + heartbeat), no pass, no push", async () => {
  const { handler, passes, pushes, background, calls } = deps({}, "2026-10-10T12:18:02Z");
  const res = await handler(post("{}", "good"));
  eq((await res.json()).due, []);
  await Promise.all(background);
  eq([passes, pushes], [[], []]);
  eq(calls, ["POST rpc/x_check_claim", "POST rpc/x_check_release covering=null"]);
});

Deno.test("the same UTC minute in EST (Nov 2) is 07:33 ET: not due", async () => {
  const { handler } = deps({}, "2026-11-02T12:33:04Z");
  const body = await (await handler(post("{}", "good"))).json();
  eq([body.slot_et, body.due], ["07:33", []]);
});

Deno.test("a key missing: the tick marks the account uncovered (the Mac keeps checking)", async () => {
  const { handler, background, calls, logs } = deps({ keys: () => ({ ...ALL, anthropic: false }) }, "2026-10-10T12:18:02Z");
  const body = await (await handler(post("{}", "good"))).json();
  await Promise.all(background);
  eq(body.key_present.anthropic, false);
  eq(calls.at(-1), "POST rpc/x_check_release covering=false");
  if (logs.some((l) => /sk-|tok/.test(l))) throw new Error("a key in the log");
});

Deno.test("dry_run: a dry pass for every cloud account, answered inline, push as a dry run, no ticks", async () => {
  const { handler, passes, pushes, calls } = deps({}, "2026-10-10T12:18:02Z");
  const res = await handler(post('{"dry_run": true}', "good"));
  eq(res.status, 200);
  const body = await res.json();
  eq([passes, pushes, calls, body.passes.length, body.dry], [["codybrown (dry)"], [true], [], 1, true]);
});

Deno.test("force: a real pass now even when not due; wait answers inline", async () => {
  const { handler, passes } = deps({}, "2026-10-10T04:18:00Z");
  const res = await handler(post('{"slug": "codybrown", "force": true, "wait": true}', "good"));
  eq(res.status, 200);
  eq(passes, ["codybrown"]);
});

Deno.test("a push that throws is reported, not fatal", async () => {
  const { handler } = deps({ push: async () => { throw new Error("boom"); } });
  const body = await (await handler(post('{"wait": true}', "good"))).json();
  eq(body.push, { error: "boom" });
});
