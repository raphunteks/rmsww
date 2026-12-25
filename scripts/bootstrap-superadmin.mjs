#!/usr/bin/env node
/**
 * One-time, safe-to-retry bootstrap of the FIRST Superadmin directly in Upstash Redis.
 *
 *   node scripts/bootstrap-superadmin.mjs --email admin@perusahaan.id --name "Superadmin RMS" [--username admin]
 *
 * - Reads KV_REST_API_URL (or UPSTASH_REDIS_REST_URL) and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_TOKEN)
 *   from environment or .env.local / .env.
 * - Password: BOOTSTRAP_PASSWORD env var, otherwise prompted without echo.
 * - --username (login UserID, 3–32 chars a-z 0-9 . _ -) is optional; default is derived from the
 *   email local part (invalid characters removed), falling back to "superadmin".
 * - Refuses to create a duplicate active Superadmin (idempotent if the same email is already Superadmin).
 */
import { Redis } from "@upstash/redis";
import { randomBytes, randomUUID, scrypt as scryptCb } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);

const email = (args.email ?? process.env.BOOTSTRAP_EMAIL ?? "").trim().toLowerCase();
const name = (args.name ?? process.env.BOOTSTRAP_NAME ?? "Superadmin RMS").trim();
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
function usernameFromEmail(value) {
  const local = (value.split("@")[0] ?? "").toLowerCase().replace(/[^a-z0-9._-]+/g, "").slice(0, 32);
  return USERNAME_RE.test(local) ? local : "superadmin";
}
const username = String(args.username ?? process.env.BOOTSTRAP_USERNAME ?? usernameFromEmail(email))
  .trim()
  .toLowerCase();
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const prefix = process.env.RMS_REDIS_PREFIX || "rms:";
const rk = (k) => `${prefix}${k}`;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

if (!url || !token) fail("KV_REST_API_URL dan KV_REST_API_TOKEN wajib di-set.");
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Gunakan --email <alamat email yang valid>.");
if (!USERNAME_RE.test(username)) fail("Gunakan --username <3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip>.");
if (!name || name.length > 120) fail('Gunakan --name "Nama Lengkap" (maks. 120 karakter).');

function promptHidden(q) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(q)) rl.output.write(s);
    };
    rl.question(q, (v) => {
      rl.close();
      process.stdout.write("\n");
      resolve(v);
    });
  });
}

function hashPassword(password) {
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, 64, { N, r, p }, (err, derived) => {
      if (err) reject(err);
      else resolve(`scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${derived.toString("hex")}`);
    });
  });
}

function parseJson(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return null;
    }
  }
  return val;
}

const redis = new Redis({ url, token });

// Initialize default app settings if not present
await redis.hsetnx(rk("settings"), "page_size", "25");
await redis.hsetnx(rk("settings"), "bulk_limit", "500");
await redis.hsetnx(rk("settings"), "submit_rate_per_minute", "30");

const existingIds = await redis.smembers(rk("users"));
if (existingIds.length > 0) {
  const rawUsers = await redis.mget(...existingIds.map((id) => rk(`user:${id}`)));
  const activeSupers = rawUsers.map(parseJson).filter((u) => u && u.role === "superadmin" && u.isActive);
  if (activeSupers.length > 0) {
    const same = activeSupers.find((u) => u.email === email);
    if (same) {
      console.log(`• Superadmin ${email} sudah aktif. Bootstrap tidak dijalankan ulang (aman).`);
      process.exit(0);
    }
    fail("Superadmin aktif sudah ada. Bootstrap ditolak.");
  }
}

const password = process.env.BOOTSTRAP_PASSWORD ?? (await promptHidden("Kata sandi Superadmin (min. 10, huruf + angka): "));
if (!password || password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  fail("Kata sandi minimal 10 karakter dan berisi huruf serta angka.");
}

const passwordHash = await hashPassword(password);
const now = new Date().toISOString();
const id = randomUUID();
const user = {
  id,
  username,
  email,
  fullName: name,
  role: "superadmin",
  isActive: true,
  passwordHash,
  createdAt: now,
  updatedAt: now,
};

// Same semantics as createUserAtomic in src/lib/redis/store.ts (username + email uniqueness).
const CREATE_USER_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return -1 end
if redis.call('EXISTS', KEYS[2]) == 1 then return -2 end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2])
redis.call('SADD', KEYS[4], ARGV[1])
return 1
`;

const created = Number(
  await redis.eval(
    CREATE_USER_LUA,
    [rk(`user_username:${username}`), rk(`user_email:${email}`), rk(`user:${id}`), rk("users")],
    [id, JSON.stringify(user)],
  ),
);

if (created === -1) fail(`UserID ${username} sudah terdaftar. Gunakan --username lain.`);
if (created !== 1) fail(`Email ${email} sudah terdaftar.`);

const WRITE_AUDIT_LUA = `
local id = redis.call('INCR', KEYS[1])
local rec = cjson.decode(ARGV[1])
rec['id'] = id
redis.call('SET', KEYS[2] .. tostring(id), cjson.encode(rec))
redis.call('ZADD', KEYS[3], id, tostring(id))
return id
`;

await redis.eval(
  WRITE_AUDIT_LUA,
  [rk("audit:seq"), rk("audit:"), rk("audit:ids")],
  [
    JSON.stringify({
      id: 0,
      actorId: null,
      action: "superadmin.bootstrapped",
      entityType: "profile",
      entityId: id,
      oldValues: null,
      newValues: { role: "superadmin" },
      metadata: { source: "bootstrap_script" },
      createdAt: now,
    }),
  ],
);

console.log(`✓ Superadmin pertama berhasil dibuat di Upstash Redis. Masuk dengan ${email} atau UserID ${username}.`);
