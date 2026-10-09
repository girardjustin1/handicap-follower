// The clerk-webhook request handler, free of Deno globals so it can be unit-tested.
//
//   POST, Svix-signed by Clerk  →  user.deleted: delete that user's data, 200
//                                  any other event: 200, ignored
//   no signing secret configured →  503 for everything (fail closed; Svix retries later)
//   bad / missing / old signature →  401
//
// Logs carry the event type, the svix-id and row counts only — never the user id or the
// payload (a Clerk user object is full of personal data).

import { secretKeyBytes, svixHeaders, verify } from "./svix.ts";

const MAX_BODY_BYTES = 256 * 1024;
const CLERK_USER_ID = /^user_[A-Za-z0-9]+$/;

export type DeleteUserData = (uid: string) => Promise<Record<string, number>>;

export interface HandlerDeps {
  /** Reads CLERK_WEBHOOK_SIGNING_SECRET ("whsec_...") per request; undefined if not set yet. */
  secret: () => string | undefined;
  deleteUserData: DeleteUserData;
  now?: () => number; // seconds since epoch
  log?: (msg: string, fields?: Record<string, unknown>) => void;
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function createHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? ((msg, fields) => console.log(JSON.stringify({ msg, ...fields })));
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));

  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    const secret = deps.secret();
    if (!secret || !secretKeyBytes(secret)) {
      log("clerk-webhook: signing secret not configured; rejecting");
      return json(503, { error: "not_configured" });
    }

    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_BODY_BYTES) return json(413, { error: "too_large" });
    const body = await req.text();
    if (body.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });

    const headers = svixHeaders(req.headers);
    const result = await verify(secret, headers, body, now());
    if (!result.ok) {
      log("clerk-webhook: rejected", { reason: result.reason });
      return json(401, { error: "invalid_signature" });
    }

    let event: { type?: unknown; data?: { id?: unknown } };
    try {
      event = JSON.parse(body);
    } catch {
      log("clerk-webhook: signed body is not JSON", { svix_id: headers.id });
      return json(400, { error: "bad_json" });
    }

    const type = typeof event.type === "string" ? event.type : "unknown";
    if (type !== "user.deleted") {
      log("clerk-webhook: ignored", { type, svix_id: headers.id });
      return json(200, { ok: true, ignored: type });
    }

    const uid = event.data?.id;
    if (typeof uid !== "string" || !CLERK_USER_ID.test(uid)) {
      log("clerk-webhook: user.deleted without a valid user id", { svix_id: headers.id });
      return json(400, { error: "bad_user_id" });
    }

    try {
      const counts = await deps.deleteUserData(uid);
      const rows = Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);
      log("clerk-webhook: user data deleted", { svix_id: headers.id, rows, counts });
      return json(200, { ok: true, deleted: counts });
    } catch (e) {
      // Svix retries non-2xx responses, and delete_user_data is idempotent.
      log("clerk-webhook: delete failed", { svix_id: headers.id, error: e instanceof Error ? e.message : "unknown" });
      return json(500, { error: "delete_failed" });
    }
  };
}
