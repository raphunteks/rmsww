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

const TEST_PREFIX = `rms_test_bulk_${randomUUID().slice(0, 8)}:`;

type AnyAccess = { userId: string; email: string; fullName: string; role: "superadmin" | "staff"; isActive: boolean };

describe.skipIf(!hasRedis)("bulk soft delete / restore of member data", () => {
  let admin: AnyAccess;
  let staff: AnyAccess;
  let keySeq = 0;

  async function seed(count: number, tag: string) {
    const { submitBulk, listMembers } = await import("@/lib/server/referrals");
    const rows = Array.from({ length: count }, (_, i) => ({ userId: `${tag}U${i}`, phoneNumber: `08120000${String(i).padStart(4, "0")}`, referral: `${tag}R${i}` }));
    const res = await submitBulk(staff, rows, `bulk_seed_${tag}_${++keySeq}`);
    expect(res.summary.accepted).toBe(count);
    const page = await listMembers(admin, { search: `${tag}U`, status: "all", pageSize: 100 });
    expect(page.rows).toHaveLength(count);
    return page.rows;
  }

  async function auditFor(action: string, ids: string[]) {
    const { listAudit } = await import("@/lib/server/audit");
    const rows = (await listAudit(admin, { action, pageSize: 500 })).rows;
    return rows.filter((r) => r.action === action && r.entityId !== null && ids.includes(r.entityId));
  }

  async function statusOf(id: string) {
    const { getReferralById } = await import("@/lib/redis/store");
    const rec = await getReferralById(id);
    return rec ? (rec.deletedAt ? "deleted" : "active") : "missing";
  }

  beforeAll(async () => {
    process.env.RMS_REDIS_PREFIX = TEST_PREFIX;
    const { createUserAtomic } = await import("@/lib/redis/store");
    const { hashPassword } = await import("@/lib/auth/password");
    const now = new Date().toISOString();
    const hash = await hashPassword("TestPass1234");
    const adminId = randomUUID();
    const staffId = randomUUID();
    await createUserAtomic({ id: adminId, username: "bulkadmin", email: "bulkadmin@test.local", fullName: "Admin Bulk", role: "superadmin", isActive: true, passwordHash: hash, createdAt: now, updatedAt: now });
    await createUserAtomic({ id: staffId, username: "bulkstaff", email: "bulkstaff@test.local", fullName: "Staff Bulk", role: "staff", isActive: true, passwordHash: hash, createdAt: now, updatedAt: now });
    admin = { userId: adminId, email: "bulkadmin@test.local", fullName: "Admin Bulk", role: "superadmin", isActive: true };
    staff = { userId: staffId, email: "bulkstaff@test.local", fullName: "Staff Bulk", role: "staff", isActive: true };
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

  it("soft-deletes in bulk: records stay stored, pairs stay reserved, one audit entry per record", async () => {
    const { adminBulkSoftDelete, listMembers, submitSingle } = await import("@/lib/server/referrals");
    const { getReferralById } = await import("@/lib/redis/store");
    const rows = await seed(3, "DEL");
    const targets = rows.slice(0, 2).map((r) => r.id);

    const res = await adminBulkSoftDelete(admin, targets);
    expect(res).toEqual({ affected: 2, skipped: 0 });

    for (const id of targets) {
      const rec = await getReferralById(id);
      expect(rec).not.toBeNull();
      expect(rec!.deletedAt).not.toBeNull();
      expect(rec!.deletedBy).toBe(admin.userId);
    }
    expect(await statusOf(rows[2]!.id)).toBe("active");

    const active = await listMembers(admin, { search: "DELU", status: "active", pageSize: 50 });
    expect(active.rows.map((r) => r.id)).toEqual([rows[2]!.id]);
    const deleted = await listMembers(admin, { search: "DELU", status: "deleted", pageSize: 50 });
    expect(deleted.rows.map((r) => r.id).sort()).toEqual([...targets].sort());

    // The global pair is still reserved after a bulk soft delete.
    const del0 = rows.find((r) => r.id === targets[0])!;
    const again = await submitSingle(staff, { userId: del0.userId.toLowerCase(), phoneNumber: "0899999999", referral: ` ${del0.referral} `, idempotencyKey: `bulk_resubmit_${++keySeq}` });
    expect(again.summary.duplicate).toBe(1);
    expect(again.results[0]).toEqual({ row: 1, status: "duplicate", errorCode: "DUPLICATE_REFERRAL" });

    const audits = await auditFor("referral.soft_deleted", targets);
    expect(audits).toHaveLength(2);
    for (const a of audits) {
      expect(a.actorId).toBe(admin.userId);
      expect(a.metadata).toMatchObject({ bulk: true });
      expect((a.oldValues as { deletedAt: string | null }).deletedAt).toBeNull();
      expect((a.newValues as { deletedAt: string | null }).deletedAt).not.toBeNull();
    }
  });

  it("restores in bulk and skips already-active, already-deleted and missing ids", async () => {
    const { adminBulkRestore, adminBulkSoftDelete, adminSoftDelete } = await import("@/lib/server/referrals");
    const rows = await seed(4, "RES");
    const [a, b, c, d] = rows.map((r) => r.id) as [string, string, string, string];
    const missing = randomUUID();

    await adminSoftDelete(admin, a); // already deleted before the bulk call
    const del = await adminBulkSoftDelete(admin, [a, b, c, missing]);
    expect(del).toEqual({ affected: 2, skipped: 2 });
    expect(await auditFor("referral.soft_deleted", [b, c]).then((x) => x.filter((e) => (e.metadata as { bulk?: boolean }).bulk))).toHaveLength(2);
    // Single delete audit for `a` has no bulk marker; bulk call did not add a second one.
    expect(await auditFor("referral.soft_deleted", [a])).toHaveLength(1);

    const res = await adminBulkRestore(admin, [a, b, d, missing]);
    expect(res).toEqual({ affected: 2, skipped: 2 }); // d is active, missing is skipped
    expect(await statusOf(a)).toBe("active");
    expect(await statusOf(b)).toBe("active");
    expect(await statusOf(c)).toBe("deleted");
    expect(await statusOf(d)).toBe("active");
    expect(await statusOf(missing)).toBe("missing");

    const restoredAudits = await auditFor("referral.restored", [a, b, c, d]);
    expect(restoredAudits.map((x) => x.entityId).sort()).toEqual([a, b].sort());
    expect(restoredAudits.every((x) => (x.metadata as { bulk?: boolean }).bulk === true)).toBe(true);

    // Second restore of the same ids does nothing.
    expect(await adminBulkRestore(admin, [a, b])).toEqual({ affected: 0, skipped: 2 });
    expect(await auditFor("referral.restored", [a, b])).toHaveLength(2);
  });

  it("forbids staff (fresh role check) and rejects invalid id lists", async () => {
    const { adminBulkRestore, adminBulkSoftDelete } = await import("@/lib/server/referrals");
    const rows = await seed(2, "SEC");
    const ids = rows.map((r) => r.id);

    await expect(adminBulkSoftDelete(staff, ids)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(adminBulkRestore(staff, ids)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // A stale session claiming superadmin is re-checked against the stored user.
    await expect(adminBulkSoftDelete({ ...staff, role: "superadmin" }, ids)).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const id of ids) expect(await statusOf(id)).toBe("active");

    const tooMany = Array.from({ length: 201 }, () => randomUUID());
    await expect(adminBulkSoftDelete(admin, tooMany)).rejects.toMatchObject({ code: "INVALID_INPUT", detail: "MEMBER_IDS_INVALID" });
    await expect(adminBulkRestore(admin, tooMany)).rejects.toMatchObject({ code: "INVALID_INPUT", detail: "MEMBER_IDS_INVALID" });
    await expect(adminBulkSoftDelete(admin, [])).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(adminBulkSoftDelete(admin, [ids[0]!, ids[0]!])).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(adminBulkSoftDelete(admin, ["not-a-uuid"])).rejects.toMatchObject({ code: "INVALID_INPUT" });
    for (const id of ids) expect(await statusOf(id)).toBe("active");

    // Exactly 200 is accepted (all missing -> all skipped).
    const max = Array.from({ length: 200 }, () => randomUUID());
    expect(await adminBulkSoftDelete(admin, max)).toEqual({ affected: 0, skipped: 200 });
  });

  it("concurrent bulk deletes of the same ids change and audit each record exactly once", async () => {
    const { adminBulkSoftDelete } = await import("@/lib/server/referrals");
    const rows = await seed(5, "RACE");
    const ids = rows.map((r) => r.id);
    const results = await Promise.all([adminBulkSoftDelete(admin, ids), adminBulkSoftDelete(admin, [...ids].reverse())]);
    expect(results[0]!.affected + results[1]!.affected).toBe(5);
    expect(results[0]!.skipped + results[1]!.skipped).toBe(5);
    expect(await auditFor("referral.soft_deleted", ids)).toHaveLength(5);
  });

  it("validates the request schema shared by the server actions and the REST route", async () => {
    const { memberBulkIdsSchema, memberBulkRequestSchema } = await import("@/features/members/bulk-schema");
    const id = randomUUID();
    expect(memberBulkRequestSchema.safeParse({ action: "delete", ids: [id] }).success).toBe(true);
    expect(memberBulkRequestSchema.safeParse({ action: "purge", ids: [id] }).success).toBe(false);
    expect(memberBulkIdsSchema.safeParse([id, id]).success).toBe(false);
    expect(memberBulkIdsSchema.safeParse(Array.from({ length: 201 }, () => randomUUID())).success).toBe(false);
    expect(memberBulkIdsSchema.safeParse([]).success).toBe(false);
  });
});
