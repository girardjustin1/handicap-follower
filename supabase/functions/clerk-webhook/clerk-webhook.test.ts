// deno test supabase/functions/clerk-webhook
//
// Signature verification against Svix's published example, plus the handler's behaviour
// for user.deleted, other events, bad signatures, stale timestamps and a missing secret.

import { sign, TOLERANCE_SECONDS, verify } from "./svix.ts";
import { createHandler, type DeleteUserData } from "./handler.ts";

function assertEquals(actual: unknown, expected: unknown, msg = "") {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg} expected ${e}, got ${a}`);
}

// From https://docs.svix.com/receiving/verifying-payloads/how-manual#example-signatures
const DOC = {
  secret: "whsec_plJ3nmyCDGBKInavdOK15jsl",
  body: '{"event_type":"ping","data":{"success":true}}',
  id: "msg_loFOjxBNrRLzqYUf",
  timestamp: "1731705121",
  signature: "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=",
};
const DOC_NOW = Number(DOC.timestamp);

Deno.test("svix: the documented example signature verifies", async () => {
  assertEquals(await sign(DOC.secret, DOC.id, DOC.timestamp, DOC.body), DOC.signature.slice(3));
  assertEquals(
    await verify(DOC.secret, { id: DOC.id, timestamp: DOC.timestamp, signature: DOC.signature }, DOC.body, DOC_NOW),
    { ok: true },
  );
});

Deno.test("svix: any matching v1 entry in a multi-signature header passes", async () => {
  const header =
    `v1,bm9ldHUjKzFob2VudXRob2VodWUzMjRvdWVvdW9ldQo= ${DOC.signature} v2,MzJsNDk4MzI0K2VvdSMjMTEjQEBAQDEyMzMzMzEyMwo=`;
  assertEquals(await verify(DOC.secret, { id: DOC.id, timestamp: DOC.timestamp, signature: header }, DOC.body, DOC_NOW), {
    ok: true,
  });
});

Deno.test("svix: bad signature, tampered body, wrong secret, wrong id are rejected", async () => {
  const h = { id: DOC.id, timestamp: DOC.timestamp, signature: DOC.signature };
  const bad = { ok: false, reason: "bad_signature" };
  assertEquals(
    await verify(DOC.secret, { ...h, signature: "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" }, DOC.body, DOC_NOW),
    bad,
  );
  assertEquals(await verify(DOC.secret, h, DOC.body.replace("true", "false"), DOC_NOW), bad);
  assertEquals(await verify("whsec_" + btoa("another secret"), h, DOC.body, DOC_NOW), bad);
  assertEquals(await verify(DOC.secret, { ...h, id: "msg_other" }, DOC.body, DOC_NOW), bad);
});

Deno.test("svix: a v2-only or garbled signature header is rejected", async () => {
  const h = { id: DOC.id, timestamp: DOC.timestamp };
  assertEquals(await verify(DOC.secret, { ...h, signature: "v2,abc=" }, DOC.body, DOC_NOW), {
    ok: false,
    reason: "no_v1_signature",
  });
  assertEquals(await verify(DOC.secret, { ...h, signature: "v1,***" }, DOC.body, DOC_NOW), {
    ok: false,
    reason: "no_v1_signature",
  });
});

Deno.test("svix: missing headers are rejected", async () => {
  const r = { ok: false, reason: "missing_headers" };
  assertEquals(await verify(DOC.secret, { id: null, timestamp: DOC.timestamp, signature: DOC.signature }, DOC.body, DOC_NOW), r);
  assertEquals(await verify(DOC.secret, { id: DOC.id, timestamp: null, signature: DOC.signature }, DOC.body, DOC_NOW), r);
  assertEquals(await verify(DOC.secret, { id: DOC.id, timestamp: DOC.timestamp, signature: null }, DOC.body, DOC_NOW), r);
});

Deno.test("svix: stale, future and non-numeric timestamps are rejected", async () => {
  const h = { id: DOC.id, timestamp: DOC.timestamp, signature: DOC.signature };
  assertEquals(await verify(DOC.secret, h, DOC.body, DOC_NOW + TOLERANCE_SECONDS), { ok: true }, "edge of window");
  assertEquals(await verify(DOC.secret, h, DOC.body, DOC_NOW + TOLERANCE_SECONDS + 1), { ok: false, reason: "stale_timestamp" });
  assertEquals(await verify(DOC.secret, h, DOC.body, DOC_NOW - TOLERANCE_SECONDS - 1), { ok: false, reason: "future_timestamp" });
  assertEquals(await verify(DOC.secret, { ...h, timestamp: "1731705121.5" }, DOC.body, DOC_NOW), {
    ok: false,
    reason: "bad_timestamp",
  });
  // The real clock: the documented example is from 2024, so it is stale today.
  assertEquals(await verify(DOC.secret, h, DOC.body), { ok: false, reason: "stale_timestamp" });
});

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

const SECRET = "whsec_" + btoa("clerk-webhook unit test secret, not a real one");
const NOW = 1_800_000_000;

async function signedRequest(body: string, opts: { secret?: string; timestamp?: number; method?: string } = {}) {
  const ts = String(opts.timestamp ?? NOW);
  const id = "msg_test123";
  const sig = await sign(opts.secret ?? SECRET, id, ts, body);
  return new Request("https://example.test/functions/v1/clerk-webhook", {
    method: opts.method ?? "POST",
    headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}`, "content-type": "application/json" },
    body: (opts.method ?? "POST") === "POST" ? body : undefined,
  });
}

function setup(opts: { secret: string | undefined } = { secret: SECRET }) {
  const secret = opts.secret;
  const calls: string[] = [];
  const logs: string[] = [];
  const deleteUserData: DeleteUserData = (uid) => {
    calls.push(uid);
    return Promise.resolve({ profiles: calls.length === 1 ? 1 : 0, takes: calls.length === 1 ? 2 : 0 });
  };
  const handler = createHandler({
    secret: () => secret,
    deleteUserData,
    now: () => NOW,
    log: (msg, fields) => logs.push(JSON.stringify({ msg, ...fields })),
  });
  return { handler, calls, logs };
}

const userDeleted = (id: string) =>
  JSON.stringify({ data: { deleted: true, id, object: "user" }, object: "event", type: "user.deleted", timestamp: NOW * 1000 });

Deno.test("handler: user.deleted deletes that user's data, and a redelivery is harmless", async () => {
  const { handler, calls, logs } = setup();
  const r1 = await handler(await signedRequest(userDeleted("user_2abcDEF123")));
  assertEquals(r1.status, 200);
  assertEquals(await r1.json(), { ok: true, deleted: { profiles: 1, takes: 2 } });
  const r2 = await handler(await signedRequest(userDeleted("user_2abcDEF123")));
  assertEquals(r2.status, 200);
  assertEquals(await r2.json(), { ok: true, deleted: { profiles: 0, takes: 0 } });
  assertEquals(calls, ["user_2abcDEF123", "user_2abcDEF123"]);
  if (logs.some((l) => l.includes("user_2abcDEF123"))) throw new Error("user id leaked into logs");
});

Deno.test("handler: other event types are acknowledged with 200 and ignored", async () => {
  const { handler, calls } = setup();
  for (const type of ["user.created", "user.updated", "session.created"]) {
    const body = JSON.stringify({ data: { id: "user_2abcDEF123", email_addresses: [{ email_address: "a@b.c" }] }, type });
    const r = await handler(await signedRequest(body));
    assertEquals(r.status, 200, type);
    assertEquals(await r.json(), { ok: true, ignored: type });
  }
  assertEquals(calls, []);
});

Deno.test("handler: unsigned, wrongly signed and stale requests get 401 and delete nothing", async () => {
  const { handler, calls } = setup();
  const body = userDeleted("user_2abcDEF123");
  const unsigned = new Request("https://example.test/", { method: "POST", body });
  assertEquals((await handler(unsigned)).status, 401);
  assertEquals((await handler(await signedRequest(body, { secret: "whsec_" + btoa("wrong") }))).status, 401);
  assertEquals((await handler(await signedRequest(body, { timestamp: NOW - TOLERANCE_SECONDS - 1 }))).status, 401);
  assertEquals((await handler(await signedRequest(body, { timestamp: NOW + TOLERANCE_SECONDS + 1 }))).status, 401);
  assertEquals(calls, []);
});

Deno.test("handler: with no signing secret configured, everything is refused (503)", async () => {
  for (const secret of [undefined, "", "not-a-whsec", "whsec_", "whsec_***"]) {
    const { handler, calls } = setup({ secret });
    const r = await handler(await signedRequest(userDeleted("user_2abcDEF123")));
    assertEquals(r.status, 503, String(secret));
    assertEquals(calls, []);
  }
});

Deno.test("handler: non-POST is 405; a signed user.deleted with a bad id is 400", async () => {
  const { handler, calls } = setup();
  assertEquals((await handler(new Request("https://example.test/", { method: "GET" }))).status, 405);
  for (const id of ["", "not_a_user", "user_x'; drop table profiles;--", 42]) {
    const body = JSON.stringify({ data: { id }, type: "user.deleted" });
    assertEquals((await handler(await signedRequest(body))).status, 400, String(id));
  }
  assertEquals((await handler(await signedRequest("not json"))).status, 400);
  assertEquals(calls, []);
});

Deno.test("handler: a failed delete returns 500 so Svix retries", async () => {
  const logs: string[] = [];
  const handler = createHandler({
    secret: () => SECRET,
    deleteUserData: () => Promise.reject(new Error("delete_user_data rpc returned 503")),
    now: () => NOW,
    log: (msg, fields) => logs.push(JSON.stringify({ msg, ...fields })),
  });
  assertEquals((await handler(await signedRequest(userDeleted("user_2abcDEF123")))).status, 500);
  if (logs.some((l) => l.includes("user_2abcDEF123"))) throw new Error("user id leaked into logs");
});
