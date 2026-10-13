// Svix webhook signature verification (Clerk sends its webhooks through Svix).
//
// Per https://docs.svix.com/receiving/verifying-payloads/how-manual:
//   signed content = `${svix-id}.${svix-timestamp}.${raw body}`
//   key            = base64-decoded part of the secret after "whsec_"
//   signature      = base64(HMAC-SHA256(key, signed content))
//   svix-signature = space-separated "v1,<base64>" entries; any one match passes
//   svix-timestamp = seconds since epoch; reject if more than 5 minutes off (either way)
//
// Uses only Web Crypto, so it runs unchanged in Deno (Edge Functions) and Node.

export const TOLERANCE_SECONDS = 5 * 60;

export type VerifyFailure =
  | "missing_headers"
  | "bad_timestamp"
  | "stale_timestamp"
  | "future_timestamp"
  | "no_v1_signature"
  | "bad_signature";

export type VerifyResult = { ok: true } | { ok: false; reason: VerifyFailure };

export interface SvixHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

export function svixHeaders(h: Headers): SvixHeaders {
  return { id: h.get("svix-id"), timestamp: h.get("svix-timestamp"), signature: h.get("svix-signature") };
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** The HMAC key bytes from a "whsec_..." secret, or null if it isn't one. */
export function secretKeyBytes(secret: string): Uint8Array<ArrayBuffer> | null {
  if (!secret.startsWith("whsec_")) return null;
  const bytes = base64ToBytes(secret.slice("whsec_".length));
  return bytes && bytes.length > 0 ? bytes : null;
}

export async function sign(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const keyBytes = secretKeyBytes(secret);
  if (!keyBytes) throw new Error("signing secret must be whsec_<base64>");
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return bytesToBase64(new Uint8Array(mac));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Verify one delivery. `body` must be the raw request body, untouched.
 * `nowSeconds` is injectable for tests.
 */
export async function verify(
  secret: string,
  headers: SvixHeaders,
  body: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<VerifyResult> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return { ok: false, reason: "missing_headers" };

  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };
  const ts = Number(timestamp);
  if (nowSeconds - ts > TOLERANCE_SECONDS) return { ok: false, reason: "stale_timestamp" };
  if (ts - nowSeconds > TOLERANCE_SECONDS) return { ok: false, reason: "future_timestamp" };

  const candidates = signature
    .split(" ")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("v1,"))
    .map((s) => base64ToBytes(s.slice(3)))
    .filter((b): b is Uint8Array<ArrayBuffer> => b !== null);
  if (candidates.length === 0) return { ok: false, reason: "no_v1_signature" };

  const expected = base64ToBytes(await sign(secret, id, timestamp, body))!;
  for (const c of candidates) {
    if (constantTimeEqual(c, expected)) return { ok: true };
  }
  return { ok: false, reason: "bad_signature" };
}
