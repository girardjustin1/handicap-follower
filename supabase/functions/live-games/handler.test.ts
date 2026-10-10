// deno test supabase/functions/live-games — the handler's auth and request rules, with a
// fake database (the pass itself is tested in engine/src/live-cloud.test.ts).
import { createHandler, type HandlerDeps } from "./handler.ts";
import type { Db, Get } from "../_shared/live-core.ts";

function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

function deps(over: Partial<HandlerDeps> = {}) {
  const calls: string[] = [];
  const rundownCalls: string[] = [];
  const db: Db = async <T,>(method: string, path: string): Promise<T> => {
    calls.push(`${method} ${path.split("?")[0]}`);
    if (path === "rpc/live_poll_claim") return { claimed: true, holder: "cloud", lease_until: null, heartbeat_at: null } as T;
    if (method === "GET") return [] as T;
    return null as T;
  };
  const rundown: Get = async <T,>(p: string) => {
    rundownCalls.push(p);
    return { body: {} as T, points: 0 };
  };
  const d: HandlerDeps = { db, rundown, haveKey: () => true, checkToken: async (t) => t === "good", runId: () => "run-1", log: () => {}, ...over };
  return { handler: createHandler(d), calls, rundownCalls };
}
const post = (body: string, token?: string) =>
  new Request("http://x/live-games", { method: "POST", body, headers: token ? { "x-live-games-token": token } : {} });

Deno.test("no or wrong token: 401, nothing read", async () => {
  const { handler, calls } = deps();
  eq((await handler(post("{}"))).status, 401);
  eq((await handler(post("{}", "bad"))).status, 401);
  eq(calls, []);
});

Deno.test("only POST", async () => {
  const { handler } = deps();
  eq((await handler(new Request("http://x/live-games"))).status, 405);
});

Deno.test("bad bodies are refused before the lease is taken", async () => {
  const { handler, calls } = deps();
  eq((await handler(post("{", "good"))).status, 400);
  eq((await handler(post('{"event": "../x"}', "good"))).status, 400);
  eq((await handler(post('{"force": true}', "good"))).status, 400);
  eq(calls, []);
});

Deno.test("a pass with nothing on the board: lease, board read, release — no TheRundown call", async () => {
  const { handler, calls, rundownCalls } = deps();
  const res = await handler(post("{}", "good"));
  eq(res.status, 200);
  const body = await res.json();
  eq([body.ran, body.ok, body.summary.polled, body.summary.datapoints], [true, true, 0, 0]);
  eq(rundownCalls, []);
  eq(calls[0], "POST rpc/live_poll_claim");
  eq(calls.at(-1), "POST rpc/live_poll_release");
});

Deno.test("the lease held by the Mac: no pass", async () => {
  const db: Db = async <T,>(_m: string, path: string): Promise<T> =>
    (path === "rpc/live_poll_claim" ? { claimed: false, holder: "mac", lease_until: "2026-10-10T19:01:00Z", heartbeat_at: null } : null) as T;
  const { handler } = deps({ db });
  const body = await (await handler(post("{}", "good"))).json();
  eq(body.ran, false);
});
