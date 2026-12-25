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

const TEST_PREFIX = `rms_test_${randomUUID().slice(0, 8)}:`;

describe.skipIf(!hasRedis)("Upstash Redis real integration tests", () => {
  let adminAccess: { userId: string; email: string; fullName: string; role: "superadmin"; isActive: true };
  let staff1Access: { userId: string; email: string; fullName: string; role: "staff"; isActive: true };
  let staff2Access: { userId: string; email: string; fullName: string; role: "staff"; isActive: true };

  beforeAll(async () => {
    process.env.RMS_REDIS_PREFIX = TEST_PREFIX;
    const { createUserAtomic } = await import("@/lib/redis/store");
    const { hashPassword } = await import("@/lib/auth/password");
    const now = new Date().toISOString();
    const hash = await hashPassword("TestPass1234");

    const adminId = randomUUID();
    const s1Id = randomUUID();
    const s2Id = randomUUID();

    await createUserAtomic({
      id: adminId,
      username: "admin",
      email: "admin@test.local",
      fullName: "Admin Uji",
      role: "superadmin",
      isActive: true,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    });
    await createUserAtomic({
      id: s1Id,
      username: "staff1",
      email: "staff1@test.local",
      fullName: "Staff Satu",
      role: "staff",
      isActive: true,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    });
    await createUserAtomic({
      id: s2Id,
      username: "staff2",
      email: "staff2@test.local",
      fullName: "Staff Dua",
      role: "staff",
      isActive: true,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    });

    adminAccess = { userId: adminId, email: "admin@test.local", fullName: "Admin Uji", role: "superadmin", isActive: true };
    staff1Access = { userId: s1Id, email: "staff1@test.local", fullName: "Staff Satu", role: "staff", isActive: true };
    staff2Access = { userId: s2Id, email: "staff2@test.local", fullName: "Staff Dua", role: "staff", isActive: true };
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

  it("enforces global pair uniqueness, preserves leading zeros, and allows repeated phone numbers", async () => {
    const { submitSingle, listMembers } = await import("@/lib/server/referrals");

    // Staff 1 submits A+B with leading-zero phone
    const r1 = await submitSingle(staff1Access, {
      userId: "00123",
      phoneNumber: "081234567890",
      referral: "REF01",
      idempotencyKey: "key_single_001",
    });
    expect(r1.summary.accepted).toBe(1);

    // Staff 2 submits same pair (case/space variant) with DIFFERENT phone -> duplicate
    const r2 = await submitSingle(staff2Access, {
      userId: "  00123 ",
      phoneNumber: "089999999999",
      referral: "ref01",
      idempotencyKey: "key_single_002",
    });
    expect(r2.summary.duplicate).toBe(1);
    expect(r2.results[0]).toEqual({ row: 1, status: "duplicate", errorCode: "DUPLICATE_REFERRAL" });

    // Staff 2 submits A+C with SAME phone -> accepted
    const r3 = await submitSingle(staff2Access, {
      userId: "00123",
      phoneNumber: "081234567890",
      referral: "REF02",
      idempotencyKey: "key_single_003",
    });
    expect(r3.summary.accepted).toBe(1);

    // Leading zeros survive storage
    const s1List = await listMembers(staff1Access, { pageSize: 25 });
    expect(s1List.rows).toHaveLength(1);
    expect(s1List.rows[0]?.userId).toBe("00123");
    expect(s1List.rows[0]?.phoneNumber).toBe("081234567890");
  });

  it("handles parallel identical submissions atomically (exactly one wins)", async () => {
    const { submitSingle } = await import("@/lib/server/referrals");
    const res = await Promise.all([
      submitSingle(staff1Access, { userId: "RACE01", phoneNumber: "0811111111", referral: "RACE_REF", idempotencyKey: "race_key_001" }),
      submitSingle(staff2Access, { userId: "race01", phoneNumber: "0822222222", referral: "race_ref", idempotencyKey: "race_key_002" }),
      submitSingle(adminAccess, { userId: " RACE01 ", phoneNumber: "0833333333", referral: "RACE_REF", idempotencyKey: "race_key_003" }),
    ]);
    const accepted = res.filter((r) => r.summary.accepted === 1);
    const dup = res.filter((r) => r.summary.duplicate === 1);
    expect(accepted).toHaveLength(1);
    expect(dup).toHaveLength(2);
  });

  it("handles mixed bulk batch, idempotency replay, and payload conflict", async () => {
    const { submitBulk } = await import("@/lib/server/referrals");
    const rows = [
      { userId: "BULK01", phoneNumber: "08120000001", referral: "BREF1" },
      { userId: "BULK01", phoneNumber: "08120000002", referral: "bref1" }, // in-batch duplicate
      { userId: "BULK02", phoneNumber: "bad-phone", referral: "BREF2" }, // invalid phone
      { userId: "BULK03", phoneNumber: "+628123456789", referral: "BREF3" },
    ];

    const first = await submitBulk(staff1Access, rows, "bulk_idem_001");
    expect(first.replayed).toBe(false);
    expect(first.summary).toEqual({ total: 4, accepted: 2, duplicate: 1, invalid: 1, failed: 0 });

    // Replay with same key & same payload -> exact stored result
    const replay = await submitBulk(staff1Access, rows, "bulk_idem_001");
    expect(replay.replayed).toBe(true);
    expect(replay.batchId).toBe(first.batchId);

    // Same key with changed phone -> IDEMPOTENCY_CONFLICT
    const changed = rows.map((r, i) => (i === 0 ? { ...r, phoneNumber: "08129999999" } : r));
    await expect(submitBulk(staff1Access, changed, "bulk_idem_001")).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });

  it("stores UTC and buckets stats by the viewer's device time zone", async () => {
    const { submitSingle, listMembers } = await import("@/lib/server/referrals");
    const { getDashboardStats, getTrend, getSettings } = await import("@/lib/server/stats");
    const { addDays, todayIn } = await import("@/lib/format");

    await submitSingle(staff1Access, { userId: "TZ-USER", phoneNumber: "0811111111", referral: "TZ-REF", idempotencyKey: "tz_key_0001" });
    const row = (await listMembers(staff1Access, { pageSize: 100 })).rows.find((r) => r.userId === "TZ-USER");
    expect(row?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);

    // The same stored instant is "today" in every zone, but the calendar day can differ.
    for (const tz of ["Pacific/Kiritimati", "Asia/Jakarta", "Asia/Makassar", "Pacific/Pago_Pago"]) {
      const today = todayIn(tz);
      const stats = await getDashboardStats(staff1Access, undefined, tz);
      expect(stats.acceptedToday).toBeGreaterThanOrEqual(1);
      const trend = await getTrend(staff1Access, addDays(today, -1), today, undefined, tz);
      expect(trend.map((t) => t.day)).toEqual([addDays(today, -1), today]);
      expect(trend.at(-1)!.accepted).toBeGreaterThanOrEqual(1);
    }
    expect(todayIn("Pacific/Kiritimati")).not.toBe(todayIn("Pacific/Pago_Pago")); // UTC+14 vs UTC-11

    // The display zone is no longer a global setting.
    expect(Object.keys(await getSettings())).not.toContain("timezone");
  });

  it("isolates staff data, preserves soft-delete reservation, transfers ownership, and protects last superadmin", async () => {
    const { listMembers, adminSoftDelete, adminRestore, adminTransfer, submitSingle } = await import("@/lib/server/referrals");
    const { updateStaff } = await import("@/lib/server/staff");
    const { listAudit } = await import("@/lib/server/audit");

    // Staff 1 tries to list Staff 2's records by passing ownerId -> still sees only own
    const s1Only = await listMembers(staff1Access, { ownerId: staff2Access.userId, pageSize: 50 });
    expect(s1Only.rows.every((r) => r.ownerId === staff1Access.userId)).toBe(true);

    // Staff 1 cannot call adminSoftDelete
    const target = s1Only.rows[0]!;
    await expect(adminSoftDelete(staff1Access, target.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Superadmin soft-deletes -> pair stays reserved
    await adminSoftDelete(adminAccess, target.id);
    const afterDel = await submitSingle(staff2Access, {
      userId: target.userId,
      phoneNumber: "0855555555",
      referral: target.referral,
      idempotencyKey: "after_del_key_1",
    });
    expect(afterDel.summary.duplicate).toBe(1);

    // Superadmin restores and transfers to Staff 2; createdByLabel stays Staff Satu
    await adminRestore(adminAccess, target.id);
    await adminTransfer(adminAccess, target.id, staff2Access.userId);
    const s2List = await listMembers(staff2Access, { pageSize: 50 });
    const transferred = s2List.rows.find((r) => r.id === target.id);
    expect(transferred?.ownerId).toBe(staff2Access.userId);
    expect(transferred?.createdByLabel).toBe("Staff Satu");

    // Audit log captured everything
    const audit = await listAudit(adminAccess, { pageSize: 50 });
    expect(audit.rows.some((a) => a.action === "referral.transferred")).toBe(true);
    expect(audit.rows.some((a) => a.action === "referral.soft_deleted")).toBe(true);

    // Cannot deactivate last active superadmin
    await expect(
      updateStaff(adminAccess, adminAccess.userId, { fullName: "Admin Uji", username: "admin", email: "admin@test.local", role: "superadmin", isActive: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Deactivating staff2 blocks subsequent operations immediately
    await updateStaff(adminAccess, staff2Access.userId, { fullName: "Staff Dua", username: "staff2", email: "staff2@test.local", role: "staff", isActive: false });
    await expect(listMembers(staff2Access, { pageSize: 10 })).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
  });
});
