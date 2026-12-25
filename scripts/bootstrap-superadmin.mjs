#!/usr/bin/env node
/**
 * One-time, safe-to-retry bootstrap of the FIRST Superadmin.
 *
 *   node scripts/bootstrap-superadmin.mjs --email admin@perusahaan.id --name "Nama Admin"
 *
 * - Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment
 *   (or from .env.local / .env in the project root).
 * - Password: BOOTSTRAP_PASSWORD env var, otherwise prompted without echo.
 *   Nothing is hardcoded and nothing secret is printed.
 * - Refuses to run once an active Superadmin exists (enforced again in SQL with an
 *   advisory lock). Re-running after a partial failure reconciles: an existing Auth
 *   user with that email is reused instead of duplicated.
 */
import { createClient } from "@supabase/supabase-js";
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
const email = (args.email ?? "").trim().toLowerCase();
const name = (args.name ?? "").trim();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}
if (!url || !secret) fail("NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY wajib di-set.");
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Gunakan --email <alamat email yang valid>.");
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

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: status, error: statusErr } = await supabase.rpc("bootstrap_status");
if (statusErr) fail("Tidak dapat memeriksa status bootstrap. Pastikan migrasi sudah diterapkan.");
if (status?.hasActiveSuperadmin) {
  console.log("• Superadmin aktif sudah ada. Bootstrap tidak dijalankan (aman).");
  process.exit(0);
}

const password = process.env.BOOTSTRAP_PASSWORD ?? (await promptHidden("Kata sandi Superadmin (min. 10, huruf + angka): "));
if (!password || password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  fail("Kata sandi minimal 10 karakter dan berisi huruf serta angka.");
}

async function findUserByEmail(target) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("Gagal membaca daftar pengguna Auth.");
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

let user = await findUserByEmail(email);
if (user) {
  console.log("• Akun Auth dengan email ini sudah ada; dipakai ulang (rekonsiliasi).");
} else {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !data.user) fail("Gagal membuat akun Auth.");
  user = data.user;
  console.log("• Akun Auth dibuat.");
}

const { data: result, error } = await supabase.rpc("bootstrap_superadmin", { p_user_id: user.id, p_full_name: name });
if (error) fail(`Bootstrap ditolak: ${error.message}`);
console.log(`✓ ${result === "ALREADY_SUPERADMIN" ? "Akun ini sudah Superadmin." : "Superadmin pertama berhasil dibuat."} Masuk dengan ${email}.`);
