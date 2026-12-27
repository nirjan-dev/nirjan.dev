import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "./worker.mjs";

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const endpoint = "https://letters.nirjan.dev/signup";
const headers = {
  Origin: "https://nirjan.dev",
  "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
  "CF-Connecting-IP": "192.0.2.1",
};
const signup = { email: "reader@example.test", consent: "yes", "cf-turnstile-response": "reader-token" };
const verified = { success: true, hostname: "nirjan.dev", action: "newsletter" };

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(schema);
  const siteverify = t.mock.method(globalThis, "fetch", async () => Response.json(verified));
  const env = {
    TURNSTILE_SECRET: "unit-test-secret",
    // Adapt D1's bind().run() to SQLite without emulating the SQL.
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { bind: (...values) => ({ run: () => statement.run(...values) }) };
      },
    },
    SIGNUP_LIMIT: { limit: () => ({ success: true }) },
  };
  const rows = () => db.prepare("SELECT * FROM newsletter_signups").all();
  const post = (body, options = {}) => worker.fetch(new Request(endpoint, {
    method: "POST", headers, body, ...options,
  }), env);
  return { db, env, rows, post, siteverify };
}

function expectRedirect(response, outcome) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `https://nirjan.dev/newsletter/${outcome}`);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.body, null);
}

test("stores only a pending request with consent and a UTC timestamp", async (t) => {
  const { post, rows, siteverify } = setup(t);
  const name = "O'Neil'); DROP TABLE newsletter_signups; --";
  const form = new URLSearchParams({
    ...signup, email: " Reader+Tag@EXAMPLE.test ", name: ` ${name} `, website: "",
  });
  expectRedirect(await post(form), "received");
  const request = new Request(...siteverify.mock.calls[0].arguments);
  assert.equal(request.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.equal(request.method, "POST");
  assert.equal(request.headers.has("CF-Connecting-IP"), false);
  assert.deepEqual(Object.fromEntries(await request.formData()), {
    secret: "unit-test-secret", response: "reader-token",
  });
  const [row] = rows();
  assert.match(row.requested_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.deepEqual({ ...row }, {
    email: "reader+tag@example.test", name, status: "pending",
    requested_at: row.requested_at, consent_version: "field-notes-monthly-v1",
  });
});

test("rejects missing, blank, oversized and repeated tokens before verification", async (t) => {
  const { post, rows, siteverify } = setup(t);
  const field = "cf-turnstile-response";
  const form = new URLSearchParams(signup);
  form.delete(field);
  expectRedirect(await post(form), "invalid");
  for (const token of ["", " ", "x".repeat(2049)]) {
    form.set(field, token);
    expectRedirect(await post(form), "invalid");
  }
  form.append(field, "another");
  expectRedirect(await post(form), "invalid");
  assert.equal(siteverify.mock.callCount(), 0);
  assert.deepEqual(rows(), []);
  form.set(field, "x".repeat(2048));
  expectRedirect(await post(form), "received");
});

test("rejects failed challenges and tokens issued for other hosts or actions", async (t) => {
  const { post, rows, siteverify } = setup(t);
  for (const result of [
    { success: false, "error-codes": ["invalid-input-response"] },
    { ...verified, hostname: "nirjan.dev.example.test" },
    { ...verified, action: "login" },
    { success: true, hostname: "nirjan.dev" },
    { success: true, action: "newsletter" },
  ]) {
    siteverify.mock.mockImplementationOnce(() => Response.json(result));
    expectRedirect(await post(new URLSearchParams(signup)), "invalid");
  }
  assert.deepEqual(rows(), []);
});

test("rechecks a spent token even when replayed with another address", async (t) => {
  const { post, rows, siteverify } = setup(t);
  expectRedirect(await post(new URLSearchParams(signup)), "received");
  siteverify.mock.mockImplementationOnce(() => Response.json({
    success: false, "error-codes": ["timeout-or-duplicate"],
  }));
  expectRedirect(await post(new URLSearchParams({ ...signup, email: "other@example.test" })), "invalid");
  assert.deepEqual(rows().map((row) => row.email), [signup.email]);
});

test("production refuses missing and test secrets without calling Siteverify", async (t) => {
  const { post, env, rows, siteverify } = setup(t);
  for (const secret of [
    undefined, " ", "1x0000000000000000000000000000000AA",
    "2x0000000000000000000000000000000AA", "3x0000000000000000000000000000000AA",
  ]) {
    env.TURNSTILE_SECRET = secret;
    expectRedirect(await post(new URLSearchParams(signup)), "unavailable");
  }
  assert.equal(siteverify.mock.callCount(), 0);
  assert.deepEqual(rows(), []);
});

test("Siteverify outages, malformed responses and configuration errors fail closed", async (t) => {
  const { post, rows, siteverify } = setup(t);
  for (const verify of [
    async () => { throw new Error("offline"); },
    () => Response.redirect("https://example.test/unexpected", 302),
    () => Response.json(verified, { status: 503 }),
    () => new Response("not JSON"),
    () => Response.json({ ...verified, success: "true" }),
    () => Response.json({ success: false, "error-codes": ["internal-error"] }),
    () => Response.json({ success: false, "error-codes": ["invalid-input-secret"] }),
  ]) {
    siteverify.mock.mockImplementationOnce(verify);
    expectRedirect(await post(new URLSearchParams(signup)), "unavailable");
  }
  assert.deepEqual(rows(), []);
});

test("only loopback preview uses the test secret and still requires Siteverify success", async (t) => {
  const { post, env, rows, siteverify } = setup(t);
  env.LOCAL_PREVIEW = "true";
  assert.equal((await post(new URLSearchParams(signup))).status, 403);
  assert.equal(siteverify.mock.callCount(), 0);

  const origin = "http://localhost:8787";
  const preview = () => worker.fetch(new Request(`${origin}/signup`, {
    method: "POST", headers: { ...headers, Origin: origin }, body: new URLSearchParams(signup),
  }), env);
  siteverify.mock.mockImplementationOnce(() => Response.json({
    success: false, "error-codes": ["invalid-input-response"],
  }));
  assert.equal((await preview()).headers.get("location"), `${origin}/newsletter/invalid`);
  assert.deepEqual(rows(), []);
  siteverify.mock.mockImplementationOnce(() => Response.json({ success: true, hostname: "example.com" }));
  assert.equal((await preview()).headers.get("location"), `${origin}/newsletter/received`);
  const request = new Request(...siteverify.mock.calls[1].arguments);
  assert.equal((await request.formData()).get("secret"), "1x0000000000000000000000000000000AA");
  assert.equal(rows()[0].email, signup.email);
});

test("duplicate requests never change names, consent, timestamps or unsubscribe state", async (t) => {
  const { db, post, rows } = setup(t);
  expectRedirect(await post(new URLSearchParams(signup)), "received");
  assert.equal(rows()[0].name, null);
  const repeat = new URLSearchParams({ ...signup, email: "READER@example.test", name: "Changed" });
  for (const status of ["pending", "subscribed", "unsubscribed"]) {
    db.prepare(`UPDATE newsletter_signups SET status = ?, consent_version = 'previous',
      requested_at = '2020-01-01 00:00:00'`).run(status);
    const before = rows();
    expectRedirect(await post(repeat), "received");
    assert.deepEqual(rows(), before);
  }
});

test("honeypot returns the same receipt without storing anything", async (t) => {
  const { post, rows } = setup(t);
  expectRedirect(await post(new URLSearchParams({ ...signup, website: "bot" })), "received");
  expectRedirect(await post("website=bot"), "received");
  assert.deepEqual(rows(), []);
});

test("accepts exact field limits, rejects overflow", async (t) => {
  const { post, rows } = setup(t);
  const email = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
  const name = "é".repeat(80);
  const form = new URLSearchParams({ ...signup, email, name });
  expectRedirect(await post(form), "received");
  form.set("email", `${email}x`);
  expectRedirect(await post(form), "invalid");
  form.set("email", signup.email);
  form.set("name", `${name}x`);
  expectRedirect(await post(form), "invalid");
  assert.deepEqual(rows().map((r) => [r.email, r.name]), [[email, name]]);
});

test("rejects malformed, ambiguous and nonconsenting submissions", async (t) => {
  const { post, rows, siteverify } = setup(t);
  const valid = new URLSearchParams(signup).toString();
  for (const body of [
    "consent=yes&cf-turnstile-response=test", "email=reader%40example.test&cf-turnstile-response=test",
    new URLSearchParams({ ...signup, consent: "on" }),
    `${valid}&consent=no`, `${valid}&email=other%40example.test`, `${valid}&name=%00`,
    `${valid}&name=%FF`, `${valid}&name=%ZZ`,
    ...["", "x..y@example.test", "a@b", "a@-b.test", "a@b@c.test", "x y@example.test"].map(
      (email) => new URLSearchParams({ ...signup, email }),
    ),
  ]) {
    expectRedirect(await post(body), "invalid");
  }
  assert.equal(siteverify.mock.callCount(), 0);
  assert.deepEqual(rows(), []);
});

test("limits actual bytes even with a chunked request", async (t) => {
  const { post, rows } = setup(t);
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`${new URLSearchParams(signup)}&padding=`));
      controller.enqueue(new TextEncoder().encode("é".repeat(2048)));
      controller.close();
    },
  });
  expectRedirect(await post(body, { duplex: "half" }), "invalid");
  assert.deepEqual(rows(), []);
});

test("requires the exact site origin and regular form encoding; no public reads", async (t) => {
  const { env, post, rows } = setup(t);
  const form = new URLSearchParams(signup);
  for (const Origin of ["null", "https://nirjan.dev.example.test", "https://letters.nirjan.dev"]) {
    expectRedirect(await post(form, { headers: { ...headers, Origin } }), "invalid");
  }
  expectRedirect(await post(form, { headers: {} }), "invalid");
  expectRedirect(await post(form, { headers: { ...headers, "Content-Type": "text/plain" } }), "invalid");
  assert.deepEqual(rows(), []);
  expectRedirect(await post(form), "received");
  for (const [url, status] of [[endpoint, 405], [`${endpoint}/list`, 404]]) {
    const response = await worker.fetch(new Request(url), env);
    assert.equal(response.status, status);
    assert.equal(response.body, null);
  }
});

test("fails closed on rate limits, limiter outages and storage errors", async (t) => {
  const { env, db, rows, post } = setup(t);
  const form = new URLSearchParams(signup);
  const limiter = env.SIGNUP_LIMIT;
  env.SIGNUP_LIMIT = { limit: () => ({ success: false }) };
  expectRedirect(await post(form), "unavailable");
  env.SIGNUP_LIMIT = { limit: async () => { throw new Error("offline"); } };
  expectRedirect(await post(form), "unavailable");
  assert.deepEqual(rows(), []);
  env.SIGNUP_LIMIT = limiter;
  db.exec("DROP TABLE newsletter_signups");
  expectRedirect(await post(form), "unavailable");
});
