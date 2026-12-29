/* POST /api/contact: the contact form, as a Vercel serverless function.

   Defences, in order: only POST, only JSON, only from our own origin, a small body, a
   per-address rate limit, a strict allowlist of fields with lengths and formats, a
   honeypot and a time trap for bots, then a plain-text email (never HTML) sent with a
   key that lives only in the server's environment. Errors to the browser are generic;
   nothing a visitor sends is logged or stored.

   Environment (set in Vercel, never in code):
     RESEND_API_KEY   key for https://resend.com, which sends the mail
     CONTACT_TO       the inbox that receives messages
     CONTACT_FROM     a sender on a domain verified with Resend, e.g. "OwnVoice <hello@ownvoice.dev>"
     CONTACT_ORIGINS  optional, comma-separated extra origins (preview deployments) */

const ORIGINS = new Set(["https://ownvoice.dev", "https://www.ownvoice.dev",
  ...(process.env.CONTACT_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean)]);
const TOPICS = new Set(["question", "research", "feedback", "other"]);
const FIELDS = new Set(["name", "email", "topic", "message", "website", "t"]);
const EMAIL = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,190}\.[A-Za-z]{2,24}$/;
const MAX_BODY = 8 * 1024, MIN_MS = 3000;
const LIMIT = 5, WINDOW_MS = 10 * 60 * 1000;

// shortcut: counts live in this one function instance, so a burst spread over several cold
// instances gets more than LIMIT through; move to Upstash or a Vercel WAF rate-limit rule if abused.
const hits = new Map();
function limited(ip, now) {
  const recent = (hits.get(ip) || []).filter((at) => now - at < WINDOW_MS);
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();
  return recent.length >= LIMIT;
}

const clean = (v) => (typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim() : null);
const oneLine = (v) => v !== null && !/[\r\n]/.test(v);

/* Returns the clean message, "bot" for a trap hit (answered as if it worked), or null. */
function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some((k) => !FIELDS.has(k))) return null;
  if (typeof body.website === "string" && body.website.length > 0) return "bot";
  if (typeof body.t !== "number" || !Number.isFinite(body.t) || body.t < MIN_MS) return "bot";
  const name = clean(body.name), email = clean(body.email), message = clean(body.message);
  const topic = TOPICS.has(body.topic) ? body.topic : null;
  if (!name || name.length > 100 || !oneLine(name)) return null;
  if (!email || email.length > 254 || !oneLine(email) || !EMAIL.test(email)) return null;
  if (!message || message.length < 10 || message.length > 4000) return null;
  if (!topic) return null;
  return { name, email, topic, message };
}

function reply(res, code, error) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(code).json(error ? { ok: false, error } : { ok: true });
}

async function sendMail({ name, email, topic, message }) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.CONTACT_FROM,
      to: [process.env.CONTACT_TO],
      reply_to: email,
      subject: `[OwnVoice contact] ${topic}`,
      text: `From: ${name}\nReply to: ${email}\nTopic: ${topic}\n\n${message}\n`,
    }),
    signal: AbortSignal.timeout(8000),
  });
  return r.ok;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return reply(res, 405, "Method not allowed"); }
  if (!ORIGINS.has(req.headers.origin || "")) return reply(res, 403, "Forbidden");
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) return reply(res, 415, "Unsupported media type");
  if (Number(req.headers["content-length"] || 0) > MAX_BODY) return reply(res, 413, "Too large");

  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip, Date.now())) { res.setHeader("Retry-After", "600"); return reply(res, 429, "Too many requests"); }

  let body = req.body;
  try { if (typeof body === "string") body = JSON.parse(body); } catch { return reply(res, 400, "Invalid input"); }
  const msg = validate(body);
  if (msg === "bot") return reply(res, 200);
  if (!msg) return reply(res, 400, "Invalid input");

  if (!process.env.RESEND_API_KEY || !process.env.CONTACT_TO || !process.env.CONTACT_FROM) return reply(res, 503, "Unavailable");
  try {
    return (await sendMail(msg)) ? reply(res, 200) : reply(res, 502, "Unavailable");
  } catch {
    return reply(res, 502, "Unavailable");
  }
};

module.exports.validate = validate;
module.exports.limited = limited;
