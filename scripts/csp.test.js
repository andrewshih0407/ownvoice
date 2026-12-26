// Every inline <script> on a page with a strict CSP must have its hash in vercel.json,
// or the browser silently refuses to run it. Edit an inline script? Re-run this; on failure,
// put the printed hash into that route's script-src.
// The homepage rule must be exactly "/": "/(index)?(.html)?" never matched it on Vercel.
// Run: node scripts/csp.test.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const site = path.join(__dirname, "..", "product-site");
const vercel = JSON.parse(fs.readFileSync(path.join(site, "vercel.json"), "utf8"));
const cspFor = (source) => vercel.headers.find((h) => h.source === source).headers.find((h) => h.key === "Content-Security-Policy").value;

for (const [file, source] of [["index.html", "/"], ["buildpage.html", "/buildpage(.html)?"]]) {
  const csp = cspFor(source);
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp), `${file}: no unsafe-inline scripts`);
  const html = fs.readFileSync(path.join(site, file), "utf8").replace(/\r\n?/g, "\n"); // the HTML parser turns CRLF into LF before hashing
  for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    const h = `'sha256-${crypto.createHash("sha256").update(body).digest("base64")}'`;
    assert.ok(csp.includes(h), `${file}: inline script hash ${h} missing from ${source}`);
  }
  assert.ok(!/ on[a-z]+=/.test(html), `${file}: no inline event handlers`);
}
for (const h of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) assert.ok(cspFor("/").includes(h), h);
console.log("csp: all checks passed");
