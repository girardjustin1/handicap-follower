// x-checks — the cloud X check for the accounts in X_CHECK_SCHEDULE (Cody Brown). pg_cron calls
// it every 15 minutes at :03/:18/:33/:48 (see supabase/migrations/20261010210000_cloud_x_checks.sql);
// the function decides from the US Eastern clock which accounts are due (../_shared/x-check.ts).
// One pass = read new posts since the cursor → Claude extraction only if there are new posts →
// TheRundown match → load → new_call Inbox rows → Web Push for unsent rows.
//
// Deployed with verify_jwt = false: pg_cron sends no Supabase JWT. The caller must send the
// x-x-checks-token header — a random secret made inside the database and kept in Vault
// (x_checks_cron_token) — checked by the service-role-only RPC x_check_check_token. Anything
// else gets 401 before a single row is read.
//
// Secrets (Edge Function secrets, set by the owner): X_BEARER_TOKEN, ANTHROPIC_API_KEY,
// THERUNDOWN_API_KEY, and for push VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL and the service key are provided by the platform. Without the first three the
// function only ticks and marks the account as not covered, so the Mac keeps checking it; without
// the VAPID keys it skips push and the Mac's `pnpm push` sends.
//
// Deploy:  Supabase MCP deploy_edge_function, entrypoint x-checks/index.ts, verify_jwt false, files
//          x-checks/index.ts, x-checks/handler.ts, _shared/x-check.ts, _shared/x-core.ts,
//          _shared/claude-core.ts, _shared/load-core.ts, _shared/match-core.ts, _shared/props.ts,
//          _shared/display-abbr.ts, _shared/notify-core.ts, _shared/sha256.ts, _shared/push-core.ts,
//          _shared/rundown-client.ts, _shared/db.ts, _shared/dedupe-core.ts
//          (or: supabase functions deploy x-checks --no-verify-jwt --project-ref onrsnvfdrmdabdfpbmfv)
// Tests:   deno test supabase/functions/x-checks · cd engine && pnpm test (x-checks.test.ts)

import Anthropic from "npm:@anthropic-ai/sdk@0.133.0";
import webpush from "npm:web-push@3.6.7";
import type { Db } from "../_shared/db.ts";
import { rundownClient } from "../_shared/rundown-client.ts";
import { pushQueued, type Send } from "../_shared/push-core.ts";
import { cloudAllowance, etClock, spentToday, xCheckPass, type PointedGet } from "../_shared/x-check.ts";
import { createHandler } from "./handler.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

// The secret key: new-style SUPABASE_SECRET_KEYS ({"default": "sb_secret_..."}) if present,
// otherwise the legacy service_role JWT. (The same as live-games/index.ts.)
function serviceKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const k = JSON.parse(keys)?.default;
      if (typeof k === "string" && k) return k;
    } catch { /* fall through */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!legacy) throw new Error("no service key in the function environment");
  return legacy;
}

const db: Db = async <T,>(method: string, path: string, body?: unknown, prefer = "return=minimal"): Promise<T> => {
  const key = serviceKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  // New sb_secret_ keys go on apikey only; a legacy JWT also goes on Authorization.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
};

const env = (k: string) => Deno.env.get(k) ?? "";
const keys = () => ({
  x: !!env("X_BEARER_TOKEN"),
  anthropic: !!env("ANTHROPIC_API_KEY"),
  rundown: !!env("THERUNDOWN_API_KEY"),
  vapid: !!(env("VAPID_PUBLIC_KEY") && env("VAPID_PRIVATE_KEY") && env("VAPID_SUBJECT")),
});

// TheRundown with what each call cost (x-datapoints); the shared client keeps under the
// plan's 5 requests a second and retries 429s.
const rundownGet = rundownClient(env("THERUNDOWN_API_KEY") || undefined, fetch);
const rundown: PointedGet = (path) => rundownGet(path);

// ---- Web Push: web-push builds the encrypted request (VAPID JWT + aes128gcm), fetch sends it.
const vapidDetails = () => ({ subject: env("VAPID_SUBJECT"), publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY") });
const send: Send = async (sub, body, opts) => {
  try {
    const r = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { vapidDetails: vapidDetails(), TTL: opts.TTL, urgency: opts.urgency });
    const res = await fetch(r.endpoint, { method: r.method, headers: r.headers as Record<string, string>, body: r.body, signal: AbortSignal.timeout(15_000) });
    const why = res.ok ? "" : (await res.text()).slice(0, 200);
    if (res.ok) await res.body?.cancel();
    return { status: res.status, why };
  } catch (e) {
    return { why: String((e as Error).message ?? e) };
  }
};
/**
 * Can this runtime build a push request? A throwaway subscription key made here, nothing sent.
 * If not, push is left to the Mac — a broken sender must never count failures against devices.
 */
async function pushSelfTest(): Promise<string | null> {
  try {
    const k = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
    const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const r = webpush.generateRequestDetails(
      { endpoint: "https://push.invalid/self-test", keys: { p256dh: b64u(raw), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } },
      "{}", { vapidDetails: vapidDetails(), TTL: 60 },
    );
    return r.body && r.headers ? null : "web-push built no request";
  } catch (e) {
    return String((e as Error).message ?? e).slice(0, 200);
  }
}

const log = (msg: string, fields?: Record<string, unknown>) => console.log(JSON.stringify({ msg, ...fields }));

Deno.serve(
  createHandler({
    db,
    checkToken: async (token) => (await db<boolean>("POST", "rpc/x_check_check_token", { p_token: token }, "")) === true,
    keys,
    pass: (slug, { dry, runId }) =>
      xCheckPass(slug, {
        db,
        holder: "cloud",
        runId,
        xToken: env("X_BEARER_TOKEN") || undefined,
        claude: env("ANTHROPIC_API_KEY") ? (new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") }) as never) : null,
        rundown,
        allowance: async () => cloudAllowance(await spentToday(db, etClock(new Date()).date, "cloud")),
        now: () => new Date(),
        log: (line) => log(`x-checks: ${line}`),
        dry,
      }),
    push: async ({ dry }) => {
      if (!keys().vapid) return { skipped: "VAPID keys not set: the Mac's pnpm push sends" };
      const broken = await pushSelfTest();
      log("x-checks: push self-test", { self_test: broken ? "failed" : "passed", ...(broken ? { why: broken } : {}) });
      if (broken) return { self_test: "failed", skipped: `push can't run here (${broken}): the Mac's pnpm push sends` };
      const lines: string[] = [];
      const r = await pushQueued(db, send, { cutoff: new Date(Date.now() - 6 * 3600_000), dryRun: dry, log: (s) => lines.push(s) });
      return { self_test: "passed", ...r, lines: lines.slice(0, 25) };
    },
    now: () => new Date(),
    runId: () => crypto.randomUUID(),
    background: (p) => EdgeRuntime.waitUntil(p),
    log,
  }),
);
