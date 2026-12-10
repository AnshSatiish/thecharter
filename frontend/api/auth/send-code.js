// POST /api/auth/send-code  { email, role: "admin" | "student", create: boolean }
// Makes a 6-digit code, stores its hash for 10 minutes and emails it. One code per email every 45 seconds, six an
// hour, and at most 120 sign-in emails an hour for the whole site, so the sending address cannot be used for spam.
const A = require("../_lib/auth");
const { sendMail } = require("../_lib/smtp");
const { codeEmail } = require("../_lib/email-template");

const GAP_SECONDS = 45, PER_EMAIL_HOUR = 6, SITE_HOUR = 120;

module.exports = async (req, res) => {
  const body = A.start(req, res); if (!body) return;
  const email = A.cleanEmail(body.email);
  if (!email) return res.status(400).json({ error: "Enter a valid email address." });
  const admin = body.role === "admin";
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  try {
    const [found, mine, all] = await Promise.all([
      A.userId(email),
      A.db(`login_codes?select=created_at&email=eq.${encodeURIComponent(email)}&created_at=gte.${encodeURIComponent(hourAgo)}&order=created_at.desc`),
      A.db(`login_codes?select=id&created_at=gte.${encodeURIComponent(hourAgo)}&limit=${SITE_HOUR}`),
    ]);
    if (mine.length && Date.now() - Date.parse(mine[0].created_at) < GAP_SECONDS * 1000)
      return res.status(429).json({ error: "Rate limit: a code was sent a moment ago." });
    if (mine.length >= PER_EMAIL_HOUR || all.length >= SITE_HOUR)
      return res.status(429).json({ error: "Rate limit: too many codes this hour." });
    let id = found;
    if (!id && body.create === true && !admin) id = await A.createUser(email);
    if (!id) return res.status(404).json({ error: "User not found." });

    const code = A.newCode();
    const expires = new Date(Date.now() + A.CODE_MINUTES * 60e3).toISOString();
    const [row] = await A.db("login_codes", { method: "POST", prefer: "return=representation",
      body: { email, user_id: id, code_hash: A.hashCode(email, code), expires_at: expires } });
    const mail = codeEmail({ code, email, admin, minutes: A.CODE_MINUTES });
    const t0 = Date.now();
    try { await sendMail({ to: email, ...mail }); }
    catch (err) {
      await A.db(`login_codes?id=eq.${row.id}`, { method: "DELETE" }).catch(() => {});
      console.error("send-code mail:", err.message);
      return res.status(502).json({ error: "The email could not be sent. Try again in a moment." });
    }
    // old rows are only needed for the hourly limits
    A.db(`login_codes?created_at=lt.${encodeURIComponent(new Date(Date.now() - 86400e3).toISOString())}`, { method: "DELETE" }).catch(() => {});
    res.setHeader("Server-Timing", `mail;dur=${Date.now() - t0}`);
    return res.status(200).json({ ok: true, expires_in: A.CODE_MINUTES * 60 });
  } catch (err) {
    console.error("send-code:", err.message);
    const missingTable = /login_codes|login_user_id|schema cache/i.test(err.message);
    return res.status(500).json({ error: missingTable
      ? "Email sign-in is not set up on this site yet (run supabase/migrations/007_login_codes.sql)."
      : "Sign-in is not working right now. Try again in a moment." });
  }
};
