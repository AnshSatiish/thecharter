// POST /api/auth/verify-code  { email, code }
// Checks the newest code sent to this email. Right: the code is used up and the page gets a 12-hour token
// ({ access_token, expires_at, user }). Wrong: the try is counted; after five wrong tries a new code is needed.
const A = require("../_lib/auth");

module.exports = async (req, res) => {
  const body = A.start(req, res); if (!body) return;
  const email = A.cleanEmail(body.email);
  const code = String(body.code || "").replace(/\s+/g, "");
  if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: "Invalid code: type the 6 digits from the email." });
  try {
    const [row] = await A.db(`login_codes?select=id,user_id,code_hash,attempts,expires_at,used_at&email=eq.${encodeURIComponent(email)}&order=created_at.desc&limit=1`);
    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now())
      return res.status(400).json({ error: "That code has expired. Send a new one." });
    if (row.attempts >= A.MAX_TRIES)
      return res.status(429).json({ error: "Too many wrong tries: the code has expired. Send a new one." });
    if (!A.sameHash(A.hashCode(email, code), row.code_hash)) {
      await A.db(`login_codes?id=eq.${row.id}`, { method: "PATCH", body: { attempts: row.attempts + 1 } });
      return res.status(400).json({ error: "Invalid code. Check it and try again." });
    }
    // used once only: the update matches nothing if another request used it first
    const used = await A.db(`login_codes?id=eq.${row.id}&used_at=is.null`, { method: "PATCH", prefer: "return=representation",
      body: { used_at: new Date().toISOString() } });
    if (!used?.length) return res.status(400).json({ error: "That code has expired. Send a new one." });
    const token = A.signToken(row.user_id, email);
    return res.status(200).json({ ...token, user: { id: row.user_id, email } });
  } catch (err) {
    console.error("verify-code:", err.message);
    return res.status(500).json({ error: "Sign-in is not working right now. Try again in a moment." });
  }
};
