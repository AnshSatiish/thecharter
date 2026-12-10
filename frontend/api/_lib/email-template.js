// The sign-in code email, in The Charter's look: the wordmark of the site's logo set in type (images are often
// blocked in mail, text never is), passport paper, charcoal and the brand red. Tables and inline styles only, so it
// renders the same in Gmail, Outlook and Apple Mail. The code is also in the subject line, so it can be read from the
// notification without opening the email.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const C = { ink: "#1f1d1b", paper: "#fbf8f3", paper2: "#f1ece4", line: "#e2dbd0", text: "#23201d", muted: "#6f675f",
            label: "#6b6154", red: "#E64626", redInk: "#C8351B", orange: "#F68B1F", gold: "#C9A86A" };
const SERIF = "Newsreader, 'Iowan Old Style', Georgia, 'Times New Roman', serif";
const SANS = "'Instrument Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const SITE = "https://thecharter.vercel.app";

function codeEmail({ code, email, admin = false, minutes = 10 }) {
  const who = admin ? "as an administrator" : "to explore the map";
  const subject = `${code} is your Charter sign-in code`;
  const text = [
    "THE CHARTER",
    "Mapping the new world",
    "",
    `Your sign-in code: ${code}`,
    "",
    `Type this code on the sign-in screen to enter The Charter ${who}.`,
    `It works for ${minutes} minutes, and only the newest code you asked for works.`,
    "",
    `This code was asked for ${email}. If that was not you, ignore this email: nobody can sign in without the code.`,
    "",
    SITE,
  ].join("\n");

  const digits = String(code).split("").map(d =>
    `<td align="center" valign="middle" width="40" height="54" style="width:40px;height:54px;border:1px solid ${C.line};border-bottom:2px solid ${C.red};border-radius:6px;background:#ffffff;font-family:${SANS};font-size:28px;line-height:54px;font-weight:600;font-variant-numeric:lining-nums tabular-nums;color:${C.ink};">${esc(d)}</td>`
  ).join(`<td width="6" style="width:6px;font-size:0;line-height:0;">&nbsp;</td>`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&family=Instrument+Sans:wght@400;600&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${C.paper2};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.paper2};">Your code is ${esc(code)}. It works for ${minutes} minutes.&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper2}" style="background:${C.paper2};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
    <tr><td bgcolor="${C.ink}" align="center" style="background:${C.ink};border-radius:12px 12px 0 0;padding:30px 24px 24px;">
      <div style="font-family:${SERIF};font-size:30px;line-height:34px;letter-spacing:9px;color:#ffffff;font-weight:400;">THE&nbsp;CHARTER</div>
      <div style="font-family:${SERIF};font-size:12px;line-height:18px;letter-spacing:3px;color:${C.orange};padding-top:10px;">MAPPING THE NEW WORLD</div>
    </td></tr>
    <tr><td bgcolor="${C.red}" style="background:${C.red};height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr><td bgcolor="${C.paper}" style="background:${C.paper};border:1px solid ${C.line};border-top:0;border-radius:0 0 12px 12px;padding:32px 28px 28px;">
      <div style="font-family:${SANS};font-size:11px;line-height:16px;letter-spacing:2px;color:${C.label};font-weight:600;">SIGN-IN CODE</div>
      <h1 style="margin:6px 0 0;font-family:${SERIF};font-size:26px;line-height:32px;font-weight:500;color:${C.text};">Here is your code</h1>
      <p style="margin:12px 0 0;font-family:${SANS};font-size:15px;line-height:23px;color:${C.text};">Type it on the sign-in screen to enter The Charter ${esc(who)}.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto 8px;"><tr>${digits}</tr></table>
      <p style="margin:12px 0 0;text-align:center;font-family:${SANS};font-size:13px;line-height:20px;color:${C.muted};">Works for ${minutes} minutes. Only the newest code works.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr><td style="border-top:1px dashed ${C.line};font-size:0;line-height:0;">&nbsp;</td></tr></table>
      <p style="margin:18px 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${C.muted};">This code was asked for <span style="color:${C.text};">${esc(email)}</span>. If that was not you, you can ignore this email: nobody can sign in without the code.</p>
    </td></tr>
    <tr><td align="center" style="padding:20px 16px 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.muted};">
      The Charter &middot; verified photojournalism and field research, placed on the map where it happened<br>
      <a href="${SITE}" style="color:${C.redInk};text-decoration:none;">thecharter.vercel.app</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}

module.exports = { codeEmail };
