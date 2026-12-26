// Checks the contact form handler (product-site/api/contact.js) without sending mail.
// Run: node scripts/contact-api.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const api = require(path.join(__dirname, "..", "product-site", "api", "contact.js"));

const good = { name: "Ana", email: "ana@example.org", topic: "question", message: "Hello, a question about tones.", website: "", t: 9000 };

function call(req) {
  return new Promise((done) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b, headers: this.headers }); } };
    api({ method: "POST", headers: { origin: "https://ownvoice.dev", "content-type": "application/json", "x-real-ip": req.ip || "1.1.1.1", ...req.headers }, body: req.body, ...req.over }, res);
  });
}

(async () => {
  // validation
  assert.deepEqual(api.validate(good), { name: "Ana", email: "ana@example.org", topic: "question", message: "Hello, a question about tones." });
  assert.equal(api.validate({ ...good, is_admin: true }), null, "unknown fields are rejected");
  assert.equal(api.validate({ ...good, name: "Ana\r\nBcc: x@y.z" }), null, "no header injection through the name");
  assert.equal(api.validate({ ...good, email: "ana@example.org\nBcc:x@y.z" }), null, "no header injection through the email");
  assert.equal(api.validate({ ...good, email: "not-an-email" }), null);
  assert.equal(api.validate({ ...good, topic: "<script>" }), null, "topic is an allowlist");
  assert.equal(api.validate({ ...good, message: "short" }), null);
  assert.equal(api.validate({ ...good, message: "x".repeat(4001) }), null);
  assert.equal(api.validate({ ...good, website: "http://spam" }), "bot", "honeypot");
  assert.equal(api.validate({ ...good, t: 500 }), "bot", "too fast to be a person");
  assert.equal(api.validate([good]), null);

  // the request gate
  assert.equal((await call({ body: good, over: { method: "GET" } })).code, 405);
  assert.equal((await call({ body: good, headers: { origin: "https://evil.example" } })).code, 403, "other origins are refused");
  assert.equal((await call({ body: good, headers: { "content-type": "text/plain" } })).code, 415, "simple cross-site form posts are refused");
  assert.equal((await call({ body: good, headers: { "content-length": "99999" } })).code, 413);
  assert.equal((await call({ body: { ...good, extra: 1 }, ip: "2.2.2.2" })).code, 400);
  assert.equal((await call({ body: { ...good, website: "x" }, ip: "3.3.3.3" })).code, 200, "bots are told it worked");
  delete process.env.RESEND_API_KEY;
  const r = await call({ body: good, ip: "4.4.4.4" });
  assert.equal(r.code, 503, "no key configured: a generic unavailable, never a stack trace");
  assert.deepEqual(r.body, { ok: false, error: "Unavailable" });
  assert.equal(r.headers["Cache-Control"], "no-store");

  // rate limit: 5 per address per 10 minutes
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await call({ body: good, ip: "5.5.5.5" })).code);
  assert.deepEqual(codes.slice(5), [429, 429]);
  console.log("contact api: all checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
