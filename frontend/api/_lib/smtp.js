// A small SMTP client (no packages to install): sends one email over TLS, by default through Gmail's mail server
// with an app password. Gmail accepts the message in about a second and delivers it within seconds.
//   SMTP_USER       the sending address, e.g. thecharter.team@gmail.com
//   SMTP_PASS       its app password (Google Account -> Security -> 2-Step Verification -> App passwords)
//   SMTP_HOST       default smtp.gmail.com     SMTP_PORT  default 465 (TLS from the first byte)
//   MAIL_FROM_NAME  default "The Charter"
// SMTP_SECURE=false talks plain text to a local test server (tests only).
const tls = require("tls");
const net = require("net");
const crypto = require("crypto");

const b64 = s => Buffer.from(s, "utf8").toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
const word = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;

function message({ from, name, to, subject, text, html }) {
  const boundary = `charter-${crypto.randomBytes(12).toString("hex")}`;
  return [
    `From: ${word(name)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${word(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1] || "thecharter"}>`,
    "Auto-Submitted: auto-generated",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(text),
    `--${boundary}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(html),
    `--${boundary}--`, "",
  ].join("\r\n");
}

function sendMail({ to, subject, text, html }) {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE !== "false";
  const user = process.env.SMTP_USER || "";
  const pass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");   // Google shows app passwords in groups of four
  const from = process.env.MAIL_FROM || user;
  const name = process.env.MAIL_FROM_NAME || "The Charter";
  if (/[\r\n<>]/.test(to) || /[\r\n<>]/.test(from)) return Promise.reject(new Error("Bad address."));

  return new Promise((resolve, reject) => {
    const sock = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    let buf = "", waiting = null, failed = null;
    const fail = err => { failed = failed || err; if (waiting) { const w = waiting; waiting = null; w.reject(failed); } sock.destroy(); };
    sock.setTimeout(10000, () => fail(new Error("The mail server did not answer in time.")));
    sock.on("error", fail);
    sock.on("data", d => { buf += d.toString("utf8"); settle(); });
    // a reply is complete at its first line of the form "250 text" (continuation lines read "250-text")
    function settle() {
      if (!waiting) return;
      const lines = buf.split("\r\n");
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3}(?: |$)/.test(lines[i])) {
          const w = waiting; waiting = null;
          buf = lines.slice(i + 1).join("\r\n");
          return w.resolve({ code: Number(lines[i].slice(0, 3)), text: lines.slice(0, i + 1).join(" | ") });
        }
      }
    }
    const reply = () => new Promise((res, rej) => { if (failed) return rej(failed); waiting = { resolve: res, reject: rej }; settle(); });
    async function step(line, ok, label) {
      if (line !== null) sock.write(`${line}\r\n`);
      const r = await reply();
      if (!ok.includes(r.code)) throw new Error(`Mail server refused ${label}: ${r.text}`);
      return r;
    }
    (async () => {
      await step(null, [220], "the connection");
      await step("EHLO thecharter.vercel.app", [250], "EHLO");
      if (user) await step(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString("base64")}`, [235], "the sign-in (check SMTP_USER and SMTP_PASS)");
      await step(`MAIL FROM:<${from}>`, [250], "the sender");
      await step(`RCPT TO:<${to}>`, [250, 251], "the recipient");
      await step("DATA", [354], "DATA");
      const body = message({ from, name, to, subject, text, html }).replace(/^\./gm, "..");
      await step(`${body}\r\n.`, [250], "the message");
      sock.write("QUIT\r\n"); sock.end();
    })().then(resolve, err => { fail(err); reject(err); });
  });
}

module.exports = { sendMail, message };
