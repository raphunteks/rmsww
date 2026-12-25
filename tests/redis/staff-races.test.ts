import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));

function loadEnvLocal() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m?.[1] && m[2] !== undefined && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

loadEnvLocal();

const hasRedis = Boolean(
  (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
    (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN),
);

const TEST_PREFIX = `rms_test_races_${randomUUID().slice(0, 8)}:`;

type AnyAccess = { userId: string; email: string; fullName: string; role: "superadmin" | "staff"; isActive: boolean };
const accessFor = (id: string, role: "superadmin" | "staff" = "superadmin"): AnyAccess => ({
  userId: id,
  email: "",
  fullName: "x",
  role,
  isActive: true,
});

let seq = 0;
async function mkUser(role: "superadmin" | "staff", opts: { email?: string | null } = {}) {
  const { createUserAtomic } = await import("@/lib/redis/store");
  const now = new Date().toISOString();
  const id = randomUUID();
  const username = `u${++seq}.${id.slice(0, 6)}`;
  expect(
    await createUserAtomic({
      id,
      username,
      email: opts.email ?? null,
      fullName: `Nama ${username}`,
      role,
      isActive: true,
      // Not a real hash: these accounts never log in.
      passwordHash: "x",
      createdAt: now,
      updatedAt: now,
    }),
  ).toBe("ok");
  return id;
}

/** Deactivates every existing superadmin (raw write) so a scenario controls exactly who is one. */
async function isolateSuperadmins() {
  const { getRedis, rk } = await import("@/lib/redis/client");
  const { getAllUsers } = await import("@/lib/redis/store");
  for (const u of await getAllUsers()) {
    if (u.role === "superadmin" && u.isActive) await getRedis().set(rk(`user:${u.id}`), JSON.stringify({ ...u, isActive: false }));
  }
}

async function activeSuperCount() {
  const { getAllUsers } = await import("@/lib/redis/store");
  return (await getAllUsers()).filter((u) => u.role === "superadmin" && u.isActive).length;
}

function tokenFromUrl(url: string) {
  return decodeURIComponent(new URL(url).searchParams.get("token_hash")!);
}

describe.skipIf(!hasRedis)("staff mutations: serialization, last-superadmin, reset links", () => {
  beforeAll(() => {
    process.env.RMS_REDIS_PREFIX = TEST_PREFIX;
  });

  afterAll(async () => {
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, { match: `${TEST_PREFIX}*`, count: 500 });
      cursor = String(next);
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  });

  it("P8: A deletes B while B demotes A (concurrently) always leaves an active superadmin", async () => {
    const { deleteStaff, updateStaff } = await import("@/lib/server/staff");
    const { getUserById } = await import("@/lib/redis/store");
    for (let round = 0; round < 6; round++) {
      await isolateSuperadmins();
      const a = await mkUser("superadmin");
      const b = await mkUser("superadmin");
      const ua = (await getUserById(a))!;
      const ops = [
        () => deleteStaff(accessFor(a), { ids: [b], transferTo: a }),
        () => updateStaff(accessFor(b), a, { fullName: ua.fullName, username: ua.username!, email: null, role: "staff", isActive: true }),
      ];
      // Alternate the start order so both interleavings get exercised.
      const res = await Promise.allSettled(round % 2 ? [ops[1]!(), ops[0]!()] : [ops[0]!(), ops[1]!()]);
      expect(await activeSuperCount()).toBeGreaterThanOrEqual(1);
      // Exactly one wins; the loser is refused because its actor lost superadmin access.
      expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = res.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("P1/P7: delete vs deactivate and mutual delete keep an active superadmin", async () => {
    const { deleteStaff, updateStaff } = await import("@/lib/server/staff");
    const { getUserById } = await import("@/lib/redis/store");
    await isolateSuperadmins();
    const a = await mkUser("superadmin");
    const b = await mkUser("superadmin");
    const ua = (await getUserById(a))!;
    await Promise.allSettled([
      deleteStaff(accessFor(a), { ids: [b], transferTo: a }),
      updateStaff(accessFor(b), a, { fullName: ua.fullName, username: ua.username!, email: null, role: "superadmin", isActive: false }),
    ]);
    expect(await activeSuperCount()).toBeGreaterThanOrEqual(1);

    await isolateSuperadmins();
    const c = await mkUser("superadmin");
    const d = await mkUser("superadmin");
    const res = await Promise.allSettled([
      deleteStaff(accessFor(c), { ids: [d], transferTo: c }),
      deleteStaff(accessFor(d), { ids: [c], transferTo: d }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await activeSuperCount()).toBe(1);
  });

  it("the Lua writes themselves refuse to remove the last active superadmin", async () => {
    const { getUserById, updateUserIdentityAtomic, deleteUserBatchAtomic, getAllUsers } = await import("@/lib/redis/store");
    await isolateSuperadmins();
    const only = await mkUser("superadmin");
    const t = await mkUser("staff");
    const cur = (await getUserById(only))!;
    const demoted = { ...cur, role: "staff" as const, updatedAt: new Date().toISOString() };
    // Without the guard key list the script refuses outright.
    expect(await updateUserIdentityAtomic(cur, demoted)).toBe("CONFLICT");
    const allIds = (await getAllUsers()).map((u) => u.id);
    expect(await updateUserIdentityAtomic(cur, demoted, allIds)).toBe("LAST_SUPERADMIN");
    expect(await updateUserIdentityAtomic(cur, { ...cur, isActive: false, updatedAt: new Date().toISOString() }, allIds)).toBe(
      "LAST_SUPERADMIN",
    );
    const del = await deleteUserBatchAtomic(only, t, new Date().toISOString(), allIds);
    expect(del.status).toBe("LAST_SUPERADMIN");
    expect((await getUserById(only))?.role).toBe("superadmin");
    expect((await getUserById(only))?.isActive).toBe(true);

    // With a second active superadmin the same change goes through.
    const second = await mkUser("superadmin");
    expect(await updateUserIdentityAtomic(cur, demoted, [...allIds, second])).toBe("ok");
  });

  it("an actor deleted while their delete waits for the lock is refused", async () => {
    const { deleteStaff } = await import("@/lib/server/staff");
    const { getUserById, deleteUserBatchAtomic, getAllUsers } = await import("@/lib/redis/store");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const a = await mkUser("superadmin");
    const b = await mkUser("superadmin");
    const c = await mkUser("superadmin");
    await getRedis().set(rk("lock:staff_delete"), "held-by-test", { ex: 30 });
    const queued = deleteStaff(accessFor(b), { ids: [c], transferTo: a }).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    await new Promise((r) => setTimeout(r, 300));
    // Simulates A deleting B while B's request is queued.
    const allIds = (await getAllUsers()).map((u) => u.id);
    expect((await deleteUserBatchAtomic(b, a, new Date().toISOString(), allIds)).done).toBe(true);
    await getRedis().del(rk("lock:staff_delete"));
    const out = await queued;
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.e).toMatchObject({ code: "FORBIDDEN" });
    expect(await getUserById(c)).not.toBeNull();
  });

  it("an actor demoted while their update waits is refused (fresh requireAdmin under the lock)", async () => {
    const { updateStaff } = await import("@/lib/server/staff");
    const { getUserById } = await import("@/lib/redis/store");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const b = await mkUser("superadmin");
    const s = await mkUser("staff");
    const us = (await getUserById(s))!;
    await getRedis().set(rk("lock:staff_delete"), "held-by-test", { ex: 30 });
    const queued = updateStaff(accessFor(b), s, { fullName: us.fullName, username: us.username!, email: null, role: "superadmin", isActive: true }).then(
      () => null,
      (e: unknown) => e,
    );
    await new Promise((r) => setTimeout(r, 300));
    const ub = (await getUserById(b))!;
    await getRedis().set(rk(`user:${b}`), JSON.stringify({ ...ub, role: "staff" }));
    await getRedis().del(rk("lock:staff_delete"));
    expect(await queued).toMatchObject({ code: "FORBIDDEN" });
    expect((await getUserById(s))?.role).toBe("staff");
  });

  it("bulk delete skips ids that no longer exist and reports accurate counts", async () => {
    const { deleteStaff } = await import("@/lib/server/staff");
    const { getUserById, deleteUserBatchAtomic } = await import("@/lib/redis/store");
    const root = await mkUser("superadmin");
    const x = await mkUser("staff");
    const y = await mkUser("staff");
    await deleteUserBatchAtomic(x, root, new Date().toISOString()); // deleted elsewhere first
    const res = await deleteStaff(accessFor(root), { ids: [x, y, randomUUID()], transferTo: root });
    expect(res).toEqual({ deleted: 1, transferred: 0 });
    expect(await getUserById(y)).toBeNull();
    // Re-running the same (now fully stale) request is a harmless no-op.
    expect(await deleteStaff(accessFor(root), { ids: [x, y], transferTo: root })).toEqual({ deleted: 0, transferred: 0 });
  });

  it("reset links are single use and invalidated by password set, deactivation and deletion", async () => {
    const { sendPasswordReset, consumeResetToken, setStaffPassword, setStaffActive, deleteStaff, issueResetTokenForEmail } = await import(
      "@/lib/server/staff"
    );
    const root = await mkUser("superadmin");
    const admin = accessFor(root);

    const s1 = await mkUser("staff");
    const t1 = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    expect(await consumeResetToken(t1)).toMatchObject({ userId: s1 });
    expect(await consumeResetToken(t1)).toBeNull();

    // Password set by a superadmin revokes every outstanding link.
    const t2a = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    const t2b = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    await setStaffPassword(admin, s1, "BrandNewPass99");
    expect(await consumeResetToken(t2a)).toBeNull();
    expect(await consumeResetToken(t2b)).toBeNull();
    // A link issued after the change still works.
    const t2c = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    expect(await consumeResetToken(t2c)).toMatchObject({ userId: s1 });

    // Deactivation revokes; reactivation does not bring the old link back.
    const t3 = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    await setStaffActive(admin, s1, false);
    await setStaffActive(admin, s1, true);
    expect(await consumeResetToken(t3)).toBeNull();

    // Self-service link (by email) revoked by deletion.
    const s2 = await mkUser("staff", { email: `s2.${randomUUID().slice(0, 6)}@test.local` });
    const { getUserById } = await import("@/lib/redis/store");
    const issued = await issueResetTokenForEmail((await getUserById(s2))!.email!);
    expect(issued).not.toBeNull();
    await deleteStaff(admin, { ids: [s2], transferTo: root });
    expect(await consumeResetToken(issued!.token)).toBeNull();

    // Own password change (e.g. via the recovery flow) revokes links too.
    const { setUserPassword } = await import("@/lib/server/staff");
    const t4 = tokenFromUrl((await sendPasswordReset(admin, s1)).resetUrl);
    await setUserPassword(s1, "AnotherPass123");
    expect(await consumeResetToken(t4)).toBeNull();
  });

  it("setStaffActive changes only the status and keeps every guard", async () => {
    const { setStaffActive, updateStaff } = await import("@/lib/server/staff");
    const { getUserById } = await import("@/lib/redis/store");
    await isolateSuperadmins();
    const root = await mkUser("superadmin");
    const s = await mkUser("staff");
    const stale = (await getUserById(s))!;
    // Someone edits the account after the table row was rendered…
    await updateStaff(accessFor(root), s, { fullName: "Nama Baru", username: "nama.baru", email: null, role: "staff", isActive: true });
    // …the quick toggle must not bring the stale values back.
    await setStaffActive(accessFor(root), s, false);
    const after = (await getUserById(s))!;
    expect(after).toMatchObject({ fullName: "Nama Baru", username: "nama.baru", isActive: false });
    expect(after.fullName).not.toBe(stale.fullName);
    await setStaffActive(accessFor(root), s, true);
    expect((await getUserById(s))!.isActive).toBe(true);

    await expect(setStaffActive(accessFor(root), root, false)).rejects.toMatchObject({ code: "FORBIDDEN", detail: "SELF_ROLE_OR_STATUS_CHANGE" });
    await expect(setStaffActive(accessFor(s), root, false)).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Deactivating the only other superadmin from a second superadmin works while one remains…
    const other = await mkUser("superadmin");
    await setStaffActive(accessFor(root), other, false);
    expect(await activeSuperCount()).toBe(1);
  });

  it("saveUser can never change role, status or identity (stale profile writes)", async () => {
    const { getUserById, saveUser } = await import("@/lib/redis/store");
    const s = await mkUser("staff");
    const stale = (await getUserById(s))!;
    expect(await saveUser({ ...stale, role: "superadmin", isActive: false, username: "hacked", fullName: "Nama Lain" })).toBe(true);
    expect(await getUserById(s)).toMatchObject({ role: "staff", isActive: true, username: stale.username, fullName: "Nama Lain" });
  });

  it("renewLock extends only a lock we still hold", async () => {
    const { renewLock, releaseLock } = await import("@/lib/redis/store");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const key = rk("lock:renew_test");
    await getRedis().set(key, "mine", { ex: 5 });
    expect(await renewLock(key, "mine", 120)).toBe(true);
    expect(await getRedis().ttl(key)).toBeGreaterThan(100);
    expect(await renewLock(key, "theirs", 120)).toBe(false);
    await releaseLock(key, "mine");
    expect(await renewLock(key, "mine", 120)).toBe(false);
  });

  it("staff performance aggregates deleted accounts into one '(akun dihapus)' row that adds up to the totals", async () => {
    const { getStaffPerformance, getTrend, DELETED_STAFF_ROW_ID } = await import("@/lib/server/stats");
    const { submitSingle } = await import("@/lib/server/referrals");
    const { deleteStaff } = await import("@/lib/server/staff");
    const { todayIn } = await import("@/lib/format");
    const root = await mkUser("superadmin");
    const g1 = await mkUser("staff");
    const g2 = await mkUser("staff");
    const tag = randomUUID().slice(0, 6);
    await submitSingle(accessFor(g1, "staff"), { userId: `PERF-${tag}-1`, phoneNumber: "0812000001", referral: "R", idempotencyKey: `perf_${tag}_k1` });
    await submitSingle(accessFor(g1, "staff"), { userId: `PERF-${tag}-1`, phoneNumber: "0812000001", referral: "R", idempotencyKey: `perf_${tag}_k2` });
    await submitSingle(accessFor(g2, "staff"), { userId: `PERF-${tag}-2`, phoneNumber: "0812000002", referral: "R", idempotencyKey: `perf_${tag}_k3` });
    await deleteStaff(accessFor(root), { ids: [g1, g2], transferTo: root });

    const today = todayIn("Asia/Jakarta");
    const perf = await getStaffPerformance(accessFor(root), today, today, "Asia/Jakarta");
    const gone = perf.filter((p) => p.staffId === DELETED_STAFF_ROW_ID);
    expect(gone).toHaveLength(1);
    expect(gone[0]).toMatchObject({ fullName: "(akun dihapus)", deleted: true, isActive: false });
    expect(gone[0]!.accepted).toBeGreaterThanOrEqual(2);
    expect(gone[0]!.duplicate).toBeGreaterThanOrEqual(1);

    const [trend] = await getTrend(accessFor(root), today, today, undefined, "Asia/Jakarta");
    const sum = (k: "accepted" | "duplicate" | "invalid") => perf.reduce((a, p) => a + p[k], 0);
    expect(sum("accepted")).toBe(trend!.accepted);
    expect(sum("duplicate")).toBe(trend!.duplicate);
    expect(sum("invalid")).toBe(trend!.invalid);
  });
});
