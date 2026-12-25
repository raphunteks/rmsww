#!/usr/bin/env node
// Production smoke test (no credentials, read-only):
//   node scripts/smoke.mjs https://rms.example.com
const base = (process.argv[2] ?? process.env.SMOKE_URL ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/smoke.mjs <https://deployment-url>");
  process.exit(1);
}
const checks = [];
const check = async (name, fn) => {
  try {
    await fn();
    checks.push([name, "OK"]);
  } catch (e) {
    checks.push([name, `GAGAL: ${e.message}`]);
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

await check("GET /api/health → 200", async () => {
  const r = await fetch(`${base}/api/health`);
  assert(r.status === 200, `status ${r.status}`);
});
await check("GET /login → 200 + security headers", async () => {
  const r = await fetch(`${base}/login`);
  assert(r.status === 200, `status ${r.status}`);
  for (const h of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options"])
    assert(r.headers.get(h), `missing ${h}`);
  assert(!r.headers.get("x-powered-by"), "x-powered-by present");
});
await check("Protected page redirects to /login", async () => {
  const r = await fetch(`${base}/admin/dashboard`, { redirect: "manual" });
  assert([302, 303, 307, 308].includes(r.status), `status ${r.status}`);
  assert((r.headers.get("location") ?? "").includes("/login"), "no login redirect");
});
await check("Anonymous API → 401 UNAUTHENTICATED", async () => {
  const r = await fetch(`${base}/api/referrals`);
  assert(r.status === 401, `status ${r.status}`);
  assert((await r.json()).error?.code === "UNAUTHENTICATED", "wrong code");
  assert((r.headers.get("cache-control") ?? "").includes("no-store"), "cacheable");
});
await check("Anonymous export → 401", async () => {
  const r = await fetch(`${base}/api/admin/reports/export?type=members&format=csv`);
  assert(r.status === 401, `status ${r.status}`);
});

console.table(Object.fromEntries(checks));
process.exit(checks.some(([, s]) => s !== "OK") ? 1 : 0);
