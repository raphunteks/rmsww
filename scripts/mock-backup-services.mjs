// KHUSUS TES LOKAL/E2E: SMTP penangkap + tiruan Upstash Developer API.
//   MAIL_DIR=/tmp/rms-mail SMTP_PORT=2525 API_PORT=8091 node scripts/mock-backup-services.mjs
// Email yang diterima disimpan sebagai file .eml di MAIL_DIR. Tidak pernah mengirim ke internet.
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SMTPServer } from "smtp-server";

const MAIL_DIR = process.env.MAIL_DIR ?? "/tmp/rms-mail";
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 2525);
const API_PORT = Number(process.env.API_PORT ?? 8091);
const USER = process.env.MOCK_SMTP_USER ?? "robot@test.local";
const PASS = process.env.MOCK_SMTP_PASS ?? "apppass1234";
const API_AUTH = `Basic ${Buffer.from(`${process.env.MOCK_API_EMAIL ?? "me@test.local"}:${process.env.MOCK_API_KEY ?? "mgmt-key"}`).toString("base64")}`;
mkdirSync(MAIL_DIR, { recursive: true });

let seq = 0;
const smtp = new SMTPServer({
  allowInsecureAuth: true,
  disabledCommands: ["STARTTLS"],
  onAuth(auth, _s, cb) {
    if (auth.username === USER && auth.password === PASS) cb(null, { user: USER });
    else cb(new Error("Invalid credentials"));
  },
  onData(stream, session, cb) {
    const chunks = [];
    stream.on("data", (c) => chunks.push(c));
    stream.on("end", () => {
      const to = session.envelope.rcptTo.map((r) => r.address).join(",");
      writeFileSync(join(MAIL_DIR, `${Date.now()}-${++seq}.eml`), `X-Envelope-To: ${to}\r\n${Buffer.concat(chunks).toString("utf8")}`);
      cb();
    });
  },
});
smtp.listen(SMTP_PORT, "127.0.0.1", () => console.log(`[mock] SMTP on ${SMTP_PORT}, mail → ${MAIL_DIR}`));

createServer((req, res) => {
  if (req.headers.authorization !== API_AUTH) return void res.writeHead(401).end();
  res.setHeader("content-type", "application/json");
  if (req.url?.startsWith("/redis/stats/")) {
    res.end(JSON.stringify({ total_monthly_requests: Number(process.env.MOCK_COMMANDS ?? 412000), total_monthly_bandwidth: 384_000_000, current_storage: 1_000_000 }));
  } else if (req.url?.startsWith("/redis/database/")) {
    res.end(JSON.stringify({ type: "free", db_disk_threshold: 268_435_456 }));
  } else res.writeHead(404).end();
}).listen(API_PORT, "127.0.0.1", () => console.log(`[mock] Upstash API on ${API_PORT}`));
