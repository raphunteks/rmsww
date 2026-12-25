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

const TEST_PREFIX = `rms_test_staff_${randomUUID().slice(0, 8)}:`;
const PASSWORD = "TestPass1234";

type AnyAccess = { userId: string; email: string; fullName: string; role: "superadmin" | "staff"; isActive: boolean };

describe.skipIf(!hasRedis)("staff management (username, password, delete + ownership transfer)", () => {
  let admin: AnyAccess;

  const accessFor = (id: string, role: "superadmin" | "staff" = "staff", fullName = "x"): AnyAccess => ({
    userId: id,
    email: "",
    fullName,
    role,
    isActive: true,
  });

  async function newStaff(username: string, fullName: string, email?: string) {
    const { createStaff, createStaffSchema } = await import("@/lib/server/staff");
    const input = createStaffSchema.parse({ fullName, username, email, password: PASSWORD });
    return createStaff(admin, input);
  }

  async function auditEntries(action: string) {
    const { listAudit } = await import("@/lib/server/audit");
    return (await listAudit(admin, { action, pageSize: 200 })).rows.filter((r) => r.action === action);
  }

  beforeAll(async () => {
    process.env.RMS_REDIS_PREFIX = TEST_PREFIX;
    const { createUserAtomic } = await import("@/lib/redis/store");
    const { hashPassword } = await import("@/lib/auth/password");
    const now = new Date().toISOString();
    const id = randomUUID();
    expect(
      await createUserAtomic({
        id,
        username: "root",
        email: "root@test.local",
        fullName: "Root Admin",
        role: "superadmin",
        isActive: true,
        passwordHash: await hashPassword(PASSWORD),
        createdAt: now,
        updatedAt: now,
      }),
    ).toBe("ok");
    admin = accessFor(id, "superadmin", "Root Admin");
  });

  afterAll(async () => {
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, { match: `${TEST_PREFIX}*`, count: 200 });
      cursor = String(next);
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  });

  it("creates a staff with UserID only (no email) and looks it up by UserID", async () => {
    const { getUserByUsername, getUserByEmail, getUserById } = await import("@/lib/redis/store");
    const { listStaff } = await import("@/lib/server/staff");
    const { getRedis } = await import("@/lib/redis/client");

    const id = await newStaff("  Budi.S ", "Budi Santoso");
    const user = await getUserById(id);
    expect(user?.username).toBe("budi.s");
    expect(user?.email).toBeNull();
    expect((await getUserByUsername("BUDI.S"))?.id).toBe(id);
    expect(await getUserByEmail("budi.s@test.local")).toBeNull();
    expect(await getRedis().exists(`${TEST_PREFIX}user_email:null`)).toBe(0);

    const row = (await listStaff(admin)).find((r) => r.id === id);
    expect(row).toMatchObject({ username: "budi.s", email: null, role: "staff", isActive: true });
  });

  it("rejects duplicate UserID and duplicate email atomically", async () => {
    const { getAllUsers } = await import("@/lib/redis/store");
    await newStaff("dup.user", "Dup Satu", "dup@test.local");

    await expect(newStaff("DUP.USER", "Dup Dua")).rejects.toMatchObject({ code: "CONFLICT", detail: "USERNAME_TAKEN" });
    await expect(newStaff("dup.other", "Dup Tiga", "DUP@test.local")).rejects.toMatchObject({
      code: "CONFLICT",
      detail: "EMAIL_TAKEN",
    });

    // Parallel creates of the same UserID: exactly one wins.
    const results = await Promise.allSettled([newStaff("race.id", "Race A"), newStaff("race.id", "Race B"), newStaff("race.id", "Race C")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getAllUsers()).filter((u) => u.username === "race.id")).toHaveLength(1);
  });

  it("supports login lookup by UserID and by email; malformed identifiers resolve to nothing", async () => {
    const { getUserByUsername, getUserByEmail } = await import("@/lib/redis/store");
    const { parseLoginIdentifier } = await import("@/lib/validation/staff");
    const { verifyPassword } = await import("@/lib/auth/password");
    const id = await newStaff("login.me", "Login Me", "login.me@test.local");

    const byName = parseLoginIdentifier("  LOGIN.ME ");
    expect(byName).toEqual({ kind: "username", value: "login.me" });
    const u1 = await getUserByUsername(byName!.value);
    expect(u1?.id).toBe(id);
    expect(await verifyPassword(PASSWORD, u1!.passwordHash)).toBe(true);

    const byMail = parseLoginIdentifier("Login.Me@Test.Local");
    expect(byMail).toEqual({ kind: "email", value: "login.me@test.local" });
    expect((await getUserByEmail(byMail!.value))?.id).toBe(id);

    expect(parseLoginIdentifier("a b")).toBeNull();
    expect(await getUserByUsername("nobody.here")).toBeNull();
  });

  it("update swaps index keys: old UserID/email freed, new ones work, taken ones rejected", async () => {
    const { getUserByUsername, getUserByEmail } = await import("@/lib/redis/store");
    const { updateStaff } = await import("@/lib/server/staff");
    const id = await newStaff("old.name", "Ganti Nama", "old@test.local");
    await newStaff("taken.name", "Pemilik Nama", "taken@test.local");

    await updateStaff(admin, id, { fullName: "Ganti Nama", username: "new.name", email: "new@test.local", role: "staff", isActive: true });
    expect(await getUserByUsername("old.name")).toBeNull();
    expect(await getUserByEmail("old@test.local")).toBeNull();
    expect((await getUserByUsername("new.name"))?.id).toBe(id);
    expect((await getUserByEmail("new@test.local"))?.id).toBe(id);

    // Freed UserID/email can be reused by another account.
    const reuse = await newStaff("old.name", "Pakai Ulang", "old@test.local");
    expect((await getUserByUsername("old.name"))?.id).toBe(reuse);

    await expect(
      updateStaff(admin, id, { fullName: "Ganti Nama", username: "taken.name", email: null, role: "staff", isActive: true }),
    ).rejects.toMatchObject({ code: "CONFLICT", detail: "USERNAME_TAKEN" });
    await expect(
      updateStaff(admin, id, { fullName: "Ganti Nama", username: "new.name", email: "taken@test.local", role: "staff", isActive: true }),
    ).rejects.toMatchObject({ code: "CONFLICT", detail: "EMAIL_TAKEN" });
    // Failed updates leave indexes untouched.
    expect((await getUserByUsername("new.name"))?.id).toBe(id);

    // Removing the email frees its index key.
    await updateStaff(admin, id, { fullName: "Ganti Nama", username: "new.name", email: null, role: "staff", isActive: true });
    expect(await getUserByEmail("new@test.local")).toBeNull();
  });

  it("keeps legacy users (no username field) valid and lets a superadmin assign one", async () => {
    const { getRedis } = await import("@/lib/redis/client");
    const { getUserById, getUserByEmail, getUserByUsername } = await import("@/lib/redis/store");
    const { updateStaff, setStaffPassword } = await import("@/lib/server/staff");
    const redis = getRedis();
    const id = randomUUID();
    const now = new Date().toISOString();
    // Legacy record shape (v1.2): no username.
    await redis.set(
      `${TEST_PREFIX}user:${id}`,
      JSON.stringify({ id, email: "legacy@test.local", fullName: "Legacy", role: "staff", isActive: true, passwordHash: "x", createdAt: now, updatedAt: now }),
    );
    await redis.set(`${TEST_PREFIX}user_email:legacy@test.local`, id);
    await redis.sadd(`${TEST_PREFIX}users`, id);

    expect((await getUserById(id))?.username).toBeNull();
    expect((await getUserByEmail("legacy@test.local"))?.id).toBe(id);

    await setStaffPassword(admin, id, "LegacyPass123");
    expect((await getUserById(id))?.username).toBeNull();

    await updateStaff(admin, id, { fullName: "Legacy", username: "legacy", email: "legacy@test.local", role: "staff", isActive: true });
    expect((await getUserByUsername("legacy"))?.id).toBe(id);
    expect((await getUserByEmail("legacy@test.local"))?.id).toBe(id);
  });

  it("setStaffPassword changes the hash, revokes all sessions and audits without the password", async () => {
    const { issueSessionToken } = await import("@/lib/auth/session");
    const { getUserById } = await import("@/lib/redis/store");
    const { setStaffPassword } = await import("@/lib/server/staff");
    const { verifyPassword } = await import("@/lib/auth/password");
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();
    const id = await newStaff("pw.user", "Ganti Sandi");
    await issueSessionToken(id);
    await issueSessionToken(id);
    const hashes = await redis.smembers<string[]>(`${TEST_PREFIX}user_sessions:${id}`);
    expect(hashes).toHaveLength(2);

    await expect(setStaffPassword(admin, id, "short")).rejects.toMatchObject({ code: "INVALID_INPUT", detail: "PASSWORD_WEAK" });
    await setStaffPassword(admin, id, "BrandNewPass99");

    expect(await verifyPassword("BrandNewPass99", (await getUserById(id))!.passwordHash)).toBe(true);
    for (const h of hashes) expect(await redis.exists(`${TEST_PREFIX}session:${h}`)).toBe(0);
    expect(await redis.exists(`${TEST_PREFIX}user_sessions:${id}`)).toBe(0);

    const entry = (await auditEntries("staff.password_set")).find((a) => a.entityId === id);
    expect(entry).toBeTruthy();
    expect(JSON.stringify(entry)).not.toContain("BrandNewPass99");

    const staffAccess = accessFor(id);
    await expect(setStaffPassword(staffAccess, id, "BrandNewPass99")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("deleteStaff transfers active + soft-deleted referrals, keeps pairs reserved and removes the account", async () => {
    const { submitSingle, adminSoftDelete, listMembers } = await import("@/lib/server/referrals");
    const { deleteStaff } = await import("@/lib/server/staff");
    const { getReferralById, getUserById, getUserByUsername, getUserByEmail } = await import("@/lib/redis/store");
    const { issueSessionToken } = await import("@/lib/auth/session");
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();

    const goneId = await newStaff("gone.staff", "Akan Dihapus", "gone@test.local");
    const keepId = await newStaff("keep.staff", "Penerima Data");
    const gone = accessFor(goneId, "staff", "Akan Dihapus");
    const keep = accessFor(keepId, "staff", "Penerima Data");

    for (const [i, ref] of ["DEL-R1", "DEL-R2", "DEL-R3"].entries()) {
      const r = await submitSingle(gone, { userId: "DEL-USER", phoneNumber: `081200000${i}0`, referral: ref, idempotencyKey: `del_key_${i}_abcdef` });
      expect(r.summary.accepted).toBe(1);
    }
    const owned = await listMembers(admin, { ownerId: goneId, status: "all", pageSize: 50 });
    expect(owned.rows).toHaveLength(3);
    const softDeleted = owned.rows.find((r) => r.referral === "DEL-R2")!;
    await adminSoftDelete(admin, softDeleted.id);
    const session = await issueSessionToken(goneId);
    expect(session).toBeTruthy();

    // Guards
    await expect(deleteStaff(admin, { ids: [admin.userId], transferTo: keepId })).rejects.toMatchObject({ code: "FORBIDDEN", detail: "SELF_DELETE" });
    await expect(deleteStaff(admin, { ids: [goneId], transferTo: goneId })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      detail: "TRANSFER_TARGET_INVALID",
    });
    await expect(deleteStaff(admin, { ids: [goneId], transferTo: randomUUID() })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      detail: "TRANSFER_TARGET_INVALID",
    });
    await expect(deleteStaff(gone, { ids: [keepId], transferTo: admin.userId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await getUserById(goneId)).not.toBeNull();

    const res = await deleteStaff(admin, { ids: [goneId], transferTo: keepId });
    expect(res).toEqual({ deleted: 1, transferred: 3 });

    // Every referral (incl. soft-deleted) now belongs to the target; creator fields unchanged.
    for (const row of owned.rows) {
      const rec = (await getReferralById(row.id))!;
      expect(rec.ownerId).toBe(keepId);
      expect(rec.createdBy).toBe(goneId);
      expect(rec.createdByName).toBe("Akan Dihapus");
    }
    expect((await getReferralById(softDeleted.id))!.deletedAt).not.toBeNull();
    expect(await redis.zcard(`${TEST_PREFIX}refs:owner:${keepId}`)).toBe(3);
    expect(await redis.exists(`${TEST_PREFIX}refs:owner:${goneId}`)).toBe(0);
    const keepAll = await listMembers(keep, { status: "all", pageSize: 50 });
    expect(keepAll.rows.map((r) => r.referral).sort()).toEqual(["DEL-R1", "DEL-R2", "DEL-R3"]);
    expect(keepAll.rows.every((r) => r.createdByLabel === "Akan Dihapus")).toBe(true);

    // Soft-deleted pair stays reserved.
    const again = await submitSingle(keep, { userId: "del-user", phoneNumber: "0899999999", referral: "del-r2", idempotencyKey: "del_resubmit_01" });
    expect(again.summary.duplicate).toBe(1);

    // Account, index keys, set membership and sessions are gone.
    expect(await getUserById(goneId)).toBeNull();
    expect(await getUserByUsername("gone.staff")).toBeNull();
    expect(await getUserByEmail("gone@test.local")).toBeNull();
    expect(await redis.exists(`${TEST_PREFIX}user:${goneId}`)).toBe(0);
    expect(await redis.exists(`${TEST_PREFIX}user_username:gone.staff`)).toBe(0);
    expect(await redis.exists(`${TEST_PREFIX}user_email:gone@test.local`)).toBe(0);
    expect(await redis.sismember(`${TEST_PREFIX}users`, goneId)).toBe(0);
    expect(await redis.exists(`${TEST_PREFIX}user_sessions:${goneId}`)).toBe(0);

    // The deleted account can no longer act; its UserID is free again.
    await expect(submitSingle(gone, { userId: "X1", phoneNumber: "0811111111", referral: "X1", idempotencyKey: "gone_after_01" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await newStaff("gone.staff", "UserID Bebas Lagi");

    // Audit: one staff.deleted entry; the deleted actor's history shows "(akun dihapus)".
    const deletedEntries = (await auditEntries("staff.deleted")).filter((a) => a.entityId === goneId);
    expect(deletedEntries).toHaveLength(1);
    expect(deletedEntries[0]).toMatchObject({
      entityType: "user",
      actorId: admin.userId,
      oldValues: { fullName: "Akan Dihapus", username: "gone.staff", email: "gone@test.local", role: "staff" },
      metadata: { transferTo: keepId, transferred: 3 },
    });
    const goneHistory = (await auditEntries("referral.batch_submitted")).filter((a) => a.actorId === goneId);
    expect(goneHistory.length).toBe(3);
    expect(goneHistory.every((a) => a.actorName === "(akun dihapus)")).toBe(true);
  });

  it("rejects an inactive transfer target", async () => {
    const { deleteStaff, updateStaff } = await import("@/lib/server/staff");
    const a = await newStaff("inact.a", "Inaktif A");
    const b = await newStaff("inact.b", "Inaktif B");
    await updateStaff(admin, b, { fullName: "Inaktif B", username: "inact.b", email: null, role: "staff", isActive: false });
    await expect(deleteStaff(admin, { ids: [a], transferTo: b })).rejects.toMatchObject({ code: "INVALID_INPUT", detail: "TRANSFER_TARGET_INVALID" });
  });

  it("guards the last active superadmin and allows deleting another superadmin", async () => {
    const { deleteStaff, updateStaff } = await import("@/lib/server/staff");
    const { getUserById } = await import("@/lib/redis/store");
    // The acting superadmin is always a remaining active superadmin, so the only way to
    // "remove the last one" is deleting yourself, which SELF_DELETE blocks first.
    await expect(deleteStaff(admin, { ids: [admin.userId], transferTo: admin.userId })).rejects.toMatchObject({ code: "FORBIDDEN" });

    const second = await newStaff("second.admin", "Admin Kedua");
    await updateStaff(admin, second, { fullName: "Admin Kedua", username: "second.admin", email: null, role: "superadmin", isActive: true });
    const secondAccess = accessFor(second, "superadmin", "Admin Kedua");
    // The second superadmin cannot remove the first one if that would leave nobody... they remain themselves.
    const res = await deleteStaff(secondAccess, { ids: [admin.userId], transferTo: second });
    expect(res.deleted).toBe(1);
    expect(await getUserById(admin.userId)).toBeNull();
    // Now `second` is the last active superadmin and cannot delete itself.
    await expect(deleteStaff(secondAccess, { ids: [second], transferTo: second })).rejects.toMatchObject({ code: "FORBIDDEN" });
    admin = secondAccess;
  });

  it("bulk-deletes 2 users with 2 staff.deleted audit entries and never orphans a concurrent submission", async () => {
    const { deleteStaff } = await import("@/lib/server/staff");
    const { submitSingle } = await import("@/lib/server/referrals");
    const { getReferralsByIds, getUserById } = await import("@/lib/redis/store");
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();

    const u1 = await newStaff("bulk.one", "Bulk Satu");
    const u2 = await newStaff("bulk.two", "Bulk Dua");
    const target = await newStaff("bulk.target", "Bulk Tujuan");
    await submitSingle(accessFor(u1), { userId: "BULK-DEL-1", phoneNumber: "0812000001", referral: "R", idempotencyKey: "bulk_del_k1" });
    await submitSingle(accessFor(u2), { userId: "BULK-DEL-2", phoneNumber: "0812000002", referral: "R", idempotencyKey: "bulk_del_k2" });

    // Race a submission by u1 against its deletion: whichever wins, no referral may be owned by u1 afterwards.
    const [del] = await Promise.allSettled([
      deleteStaff(admin, { ids: [u1, u2], transferTo: target }),
      submitSingle(accessFor(u1), { userId: "BULK-RACE", phoneNumber: "0812000003", referral: "R", idempotencyKey: "bulk_del_race" }),
    ]);
    expect(del.status).toBe("fulfilled");
    if (del.status === "fulfilled") expect(del.value.deleted).toBe(2);
    expect(await getUserById(u1)).toBeNull();
    expect(await getUserById(u2)).toBeNull();

    const allIds = await redis.zrange<string[]>(`${TEST_PREFIX}refs:all`, 0, -1);
    const all = await getReferralsByIds(allIds);
    expect(all.some((r) => r.ownerId === u1 || r.ownerId === u2)).toBe(false);
    const targetIds = await redis.zrange<string[]>(`${TEST_PREFIX}refs:owner:${target}`, 0, -1);
    expect(new Set(targetIds)).toEqual(new Set(all.filter((r) => r.ownerId === target).map((r) => r.id)));

    const entries = (await auditEntries("staff.deleted")).filter((a) => a.entityId === u1 || a.entityId === u2);
    expect(entries).toHaveLength(2);
  });

  it("staff performance shows deleted users only as the aggregate '(akun dihapus)' row", async () => {
    const { getStaffPerformance, DELETED_STAFF_ROW_ID } = await import("@/lib/server/stats");
    const { todayIn } = await import("@/lib/format");
    const today = todayIn("Asia/Jakarta");
    const perf = await getStaffPerformance(admin, today, today, "Asia/Jakarta");
    const { getAllUsers } = await import("@/lib/redis/store");
    const ids = new Set((await getAllUsers()).map((u) => u.id));
    expect(perf.every((p) => ids.has(p.staffId) || p.staffId === DELETED_STAFF_ROW_ID)).toBe(true);
    // Attempts by the deleted "gone.staff" / bulk users were made today.
    const gone = perf.filter((p) => p.staffId === DELETED_STAFF_ROW_ID);
    expect(gone).toHaveLength(1);
    expect(gone[0]).toMatchObject({ fullName: "(akun dihapus)", deleted: true });
  });
});
