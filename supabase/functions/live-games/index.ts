// live-games — the cloud live-score poller. pg_cron calls it every 2 minutes (see
// supabase/migrations/20261010180000_cloud_live_scores.sql); one call = one pass of the
// shared poller (../_shared/live-core.ts, the same code as the Mac's `pnpm live-games`).
//
// Deployed with verify_jwt = false: pg_cron sends no Supabase JWT. The caller must send
// the x-live-games-token header — a random secret made inside the database and kept in
// Vault (live_games_cron_token) — checked by the service-role-only RPC
// live_poll_check_token. Anything else gets 401 before a single row is read.
//
// Secrets: THERUNDOWN_API_KEY (Edge Function secret, set by the owner). SUPABASE_URL and
// the service key are provided by the platform.
//
// Deploy:  Supabase MCP deploy_edge_function, entrypoint live-games/index.ts, files
//          live-games/index.ts, live-games/handler.ts, _shared/live-core.ts, _shared/db.ts, _shared/rundown-client.ts, _shared/display-abbr.ts
//          (or: supabase functions deploy live-games --no-verify-jwt --project-ref onrsnvfdrmdabdfpbmfv)
// Tests:   deno test supabase/functions/live-games

import { rundownClient, type Db } from "../_shared/live-core.ts";
import { createHandler } from "./handler.ts";

// The secret key: new-style SUPABASE_SECRET_KEYS ({"default": "sb_secret_..."}) if present,
// otherwise the legacy service_role JWT.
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

Deno.serve(
  createHandler({
    db,
    rundown: rundownClient(Deno.env.get("THERUNDOWN_API_KEY"), fetch),
    haveKey: () => !!Deno.env.get("THERUNDOWN_API_KEY"),
    checkToken: async (token) => (await db<boolean>("POST", "rpc/live_poll_check_token", { p_token: token }, "")) === true,
    runId: () => crypto.randomUUID(),
  }),
);
