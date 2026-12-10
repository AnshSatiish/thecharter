// Shared by api/auth/send-code.js and api/auth/verify-code.js: The Charter's own email-code sign-in.
// Supabase is only the database here. This server makes the code, keeps a keyed hash of it (never the code itself) in
// public.login_codes, emails it (smtp.js), checks it, then signs a 12-hour token with the project's JWT secret. The
// database accepts that token like any signed-in request, so the row-level security rules (is_admin() and the rest,
// all based on auth.uid()) work unchanged. Files in api/ that start with "_" are not deployed as functions.
//
// Environment variables (Vercel -> Settings -> Environment Variables), all server-side only:
//   SUPABASE_SERVICE_ROLE_KEY  reads and writes login_codes; never sent to the page
//   SUPABASE_JWT_SECRET        Supabase -> Project Settings -> API -> JWT secret; signs the token and keys the code hash
//   SMTP_USER, SMTP_PASS       the sending Gmail address and its 16-character app password (see smtp.js)
const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://gzpehxnpswhaonhimbhu.supabase.co";
const ALLOWED = /^(https:\/\/thecharter(-[a-z0-9-]+)?\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const CODE_MINUTES = 10;      // a code works for 10 minutes
const MAX_TRIES = 5;          // wrong guesses allowed on one code before a new one is needed
const SESSION_HOURS = 12;     // same as the site's own 12-hour sign-in rule
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function missing() {
  return ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_JWT_SECRET", "SMTP_USER", "SMTP_PASS"].filter(k => !process.env[k]);
}

// POST only, from this site only; returns the parsed body, or null after answering the request itself.
function start(req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "Use POST." }); return null; }
  const origin = req.headers.origin || "";
  if (origin && !ALLOWED.test(origin)) { res.status(403).json({ error: "This site only." }); return null; }
  const gaps = missing();
  if (gaps.length) { res.status(503).json({ error: `Email sign-in is not set up on this site yet (missing ${gaps.join(", ")}).` }); return null; }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  return body || {};
}

const cleanEmail = v => {
  const e = String(v || "").trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
};

// PostgREST with the service role key (bypasses row-level security; login_codes has no policies on purpose).
async function db(path, { method = "GET", body, prefer } = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) throw new Error(`Database ${r.status}: ${data?.message || text}`);
  return data;
}

// The account id behind an email (supabase/migrations/007_login_codes.sql, login_user_id), or null.
async function userId(email) {
  const id = await db("rpc/login_user_id", { method: "POST", body: { p_email: email } });
  return typeof id === "string" && id ? id : null;
}

// A new account row for a first-time student (only used when students need a code, CHARTER_STUDENT_OPEN = false).
// Project and administrator tables point at these ids, so accounts stay in the same table as before.
async function createUser(email) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const data = await r.json().catch(() => ({}));
  if (r.ok && data?.id) return data.id;
  return userId(email);   // created a moment ago by another request
}

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");
const hashCode = (email, code) =>
  crypto.createHmac("sha256", process.env.SUPABASE_JWT_SECRET).update(`login-code:${email}:${code}`).digest("hex");
function sameHash(a, b) {
  const x = Buffer.from(String(a), "hex"), y = Buffer.from(String(b), "hex");
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// HS256 token in the shape Supabase expects: role "authenticated", the account id in sub.
function signToken(id, email) {
  const now = Math.floor(Date.now() / 1000), exp = now + SESSION_HOURS * 3600;
  const part = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = part({ alg: "HS256", typ: "JWT" });
  const body = part({ aud: "authenticated", role: "authenticated", sub: id, email, iat: now, exp,
                      iss: "thecharter", amr: [{ method: "otp", timestamp: now }] });
  const sig = crypto.createHmac("sha256", process.env.SUPABASE_JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return { access_token: `${head}.${body}.${sig}`, expires_at: exp };
}

module.exports = { start, cleanEmail, db, userId, createUser, newCode, hashCode, sameHash, signToken,
                   CODE_MINUTES, MAX_TRIES, SESSION_HOURS };
