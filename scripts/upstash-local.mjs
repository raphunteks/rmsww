// Emulator lokal Upstash Redis REST API di atas redis-server, KHUSUS untuk tes
// (npm run test:redis / E2E) tanpa akun Upstash. Jangan dipakai di production.
//
//   redis-server --port 6390 --save "" --appendonly no &
//   node scripts/upstash-local.mjs &
//   KV_REST_API_URL=http://127.0.0.1:8079 KV_REST_API_TOKEN=local-test-token npm run test:redis
//
// Mendukung POST /, /pipeline, /multi-exec, Bearer token, dan Upstash-Encoding: base64.
import http from "node:http";
import net from "node:net";

const PORT = Number(process.env.SHIM_PORT ?? 8079);
const REDIS_PORT = Number(process.env.REDIS_PORT ?? 6390);
const TOKEN = process.env.SHIM_TOKEN ?? "local-test-token";

function encode(args) {
  const parts = [Buffer.from(`*${args.length}\r\n`)];
  for (const a of args) {
    const b = Buffer.from(String(a), "utf8");
    parts.push(Buffer.from(`$${b.length}\r\n`), b, Buffer.from("\r\n"));
  }
  return Buffer.concat(parts);
}

class Conn {
  constructor() {
    this.sock = net.connect(REDIS_PORT, "127.0.0.1");
    this.buf = Buffer.alloc(0);
    this.waiters = [];
    this.sock.on("data", (d) => {
      this.buf = Buffer.concat([this.buf, d]);
      this.drain();
    });
    this.ready = new Promise((r) => this.sock.once("connect", r));
  }
  drain() {
    while (this.waiters.length) {
      const r = parse(this.buf, 0);
      if (!r) return;
      this.buf = this.buf.subarray(r.end);
      this.waiters.shift()(r.value);
    }
  }
  send(args) {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      this.sock.write(encode(args));
    });
  }
  close() { this.sock.end(); }
}

function parse(buf, i) {
  if (i >= buf.length) return null;
  const nl = buf.indexOf("\r\n", i);
  if (nl < 0) return null;
  const t = String.fromCharCode(buf[i]);
  const line = buf.toString("utf8", i + 1, nl);
  if (t === "+") return { value: { status: line }, end: nl + 2 };
  if (t === "-") return { value: { error: line }, end: nl + 2 };
  if (t === ":") return { value: Number(line), end: nl + 2 };
  if (t === "$") {
    const n = Number(line);
    if (n < 0) return { value: null, end: nl + 2 };
    if (buf.length < nl + 2 + n + 2) return null;
    return { value: { bulk: buf.subarray(nl + 2, nl + 2 + n) }, end: nl + 2 + n + 2 };
  }
  if (t === "*") {
    const n = Number(line);
    if (n < 0) return { value: null, end: nl + 2 };
    const arr = [];
    let j = nl + 2;
    for (let k = 0; k < n; k++) {
      const r = parse(buf, j);
      if (!r) return null;
      arr.push(r.value);
      j = r.end;
    }
    return { value: arr, end: j };
  }
  throw new Error("bad RESP " + t);
}

function toJson(v, b64) {
  if (v === null || typeof v === "number") return v;
  if (Array.isArray(v)) return v.map((x) => toJson(x, b64));
  if (v.status !== undefined) return v.status;
  if (v.bulk !== undefined) return b64 ? v.bulk.toString("base64") : v.bulk.toString("utf8");
  if (v.error !== undefined) throw Object.assign(new Error(v.error), { redis: true });
  return v;
}

function wrap(v, b64) {
  if (v && v.error !== undefined) return { error: v.error };
  try { return { result: toJson(v, b64) }; } catch (e) { return { error: e.message }; }
}

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const send = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: "Unauthorized" });
  const b64 = String(req.headers["upstash-encoding"] ?? "").toLowerCase() === "base64";
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"); } catch { return send(400, { error: "bad json" }); }
  const conn = new Conn();
  await conn.ready;
  try {
    const path = (req.url ?? "/").split("?")[0];
    if (path === "/pipeline") {
      const out = [];
      for (const cmd of body) out.push(wrap(await conn.send(cmd.map(String)), b64));
      return send(200, out);
    }
    if (path === "/multi-exec") {
      await conn.send(["MULTI"]);
      const queued = [];
      for (const cmd of body) queued.push(await conn.send(cmd.map(String)));
      const exec = await conn.send(["EXEC"]);
      const bad = queued.find((q) => q && q.error);
      if (bad || exec === null || (exec && exec.error)) return send(400, { error: (bad ?? exec)?.error ?? "EXECABORT" });
      return send(200, exec.map((v) => wrap(v, b64)));
    }
    const r = wrap(await conn.send(body.map(String)), b64);
    return send(r.error ? 400 : 200, r);
  } catch (e) {
    return send(500, { error: String(e) });
  } finally {
    conn.close();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`upstash shim on ${PORT} -> redis ${REDIS_PORT}`));
