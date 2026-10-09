// clerk-webhook — Clerk's user.deleted webhook → private.delete_user_data(user id).
//
// Deployed with verify_jwt = false: Clerk can't send a Supabase JWT, so the Svix signature
// (checked in handler.ts) is the only authentication. Until CLERK_WEBHOOK_SIGNING_SECRET is
// set, every request is refused with 503.
//
// Deploy:  supabase functions deploy clerk-webhook --no-verify-jwt --project-ref onrsnvfdrmdabdfpbmfv
// Tests:   deno test supabase/functions/clerk-webhook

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

async function deleteUserData(uid: string): Promise<Record<string, number>> {
  const key = serviceKey();
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: key };
  // New sb_secret_ keys go on apikey only; a legacy JWT also goes on Authorization.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/delete_user_data`, {
    method: "POST",
    headers,
    body: JSON.stringify({ uid }),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`delete_user_data rpc returned ${res.status}`);
  }
  return await res.json();
}

Deno.serve(
  createHandler({
    secret: () => Deno.env.get("CLERK_WEBHOOK_SIGNING_SECRET"),
    deleteUserData,
  }),
);
