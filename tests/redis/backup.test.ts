import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";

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
  (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN),
);

const tag = randomUUID().slice(0, 8);
const PREFIX_A = `rms_test_bk_a_${tag}:`;
const PREFIX_B = `rms_test_bk_b_${tag}:`;
const PREFIX_C = `rms_test_bk_c_${tag}:`;
const usePrefix = (p: string) => (process.env.RMS_REDIS_PREFIX = p);

type AnyAccess = { userId: string; email: string; fullName: string; role: "superadmin" | "staff"; isActive: boolean };

describe.skipIf(!hasRedis)("backup snapshot, email and restore", () => {
  let admin: AnyAccess;
  let staff: AnyAccess;
  let file: Buffer;

  beforeAll(async () => {
    usePrefix(PREFIX_A);
    const { createUserAtomic, writeAudit } = await import("@/lib/redis/store");
    const { hashPassword } = await import("@/lib/auth/password");
    const { submitBulk, adminBulkSoftDelete, listMembers } = await import("@/lib/server/referrals");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const now = new Date().toISOString();
    const hash = await hashPassword("TestPass1234");
    admin = { userId: randomUUID(), email: "bkadmin@test.local", fullName: "Admin Backup", role: "superadmin", isActive: true };
    staff = { userId: randomUUID(), email: "bkstaff@test.local", fullName: "Staff Backup", role: "staff", isActive: true };
    await createUserAtomic({ id: admin.userId, username: "bkadmin", email: admin.email, fullName: admin.fullName, role: "superadmin", isActive: true, passwordHash: hash, createdAt: now, updatedAt: now });
    await createUserAtomic({ id: staff.userId, username: "bkstaff", email: staff.email, fullName: staff.fullName, role: "staff", isActive: true, passwordHash: hash, createdAt: now, updatedAt: now });
    const rows = Array.from({ length: 4 }, (_, i) => ({ userId: `BK${i}`, phoneNumber: `0812000${String(i).padStart(4, "0")}`, referral: `REF${i}` }));
    rows.push({ userId: "BK0", phoneNumber: "081200000099", referral: "REF0" }); // duplicate → attempt only
    const res = await submitBulk(staff, rows, `bk_seed_${tag}`);
    expect(res.summary.accepted).toBe(4);
    const page = await listMembers(admin, { search: "BK", status: "all", pageSize: 50 });
    await adminBulkSoftDelete(admin, [page.rows.find((r) => r.userId === "BK3")!.id]);
    await getRedis().hset(rk("settings"), { page_size: "50" });
    await writeAudit({ actorId: admin.userId, action: "test.marker", entityType: "test", entityId: null });
  });

  afterAll(async () => {
    const { getRedis } = await import("@/lib/redis/client");
    const redis = getRedis();
    for (const p of [PREFIX_A, PREFIX_B, PREFIX_C]) {
      let cursor = "0";
      do {
        const [next, keys] = await redis.scan(cursor, { match: `${p}*`, count: 500 });
        cursor = String(next);
        if (keys.length) await redis.del(...keys);
      } while (cursor !== "0");
    }
  });

  it("reads every record into the snapshot, without sessions or rate-limit keys", async () => {
    usePrefix(PREFIX_A);
    const { readSnapshot } = await import("@/lib/server/backup/snapshot");
    const { encodeSnapshot, decodeSnapshot } = await import("@/lib/server/backup/format");
    const snap = await readSnapshot();
    expect(snap.users.map((u) => u.username).sort()).toEqual(["bkadmin", "bkstaff"]);
    expect(snap.referrals).toHaveLength(4);
    expect(snap.referrals.filter((r) => r.deletedAt)).toHaveLength(1);
    expect(snap.referrals.find((r) => r.userId === "BK0")!.phoneNumber).toBe("08120000000");
    expect(snap.attempts).toHaveLength(5);
    expect(snap.audit.some((a) => a.action === "test.marker")).toBe(true);
    expect(snap.settings.page_size).toBe("50");
    file = encodeSnapshot(snap, "kunci-uji");
    expect(decodeSnapshot(file, "kunci-uji").referrals).toHaveLength(4);
  });

  it("merge into the same data adds nothing and overwrites nothing", async () => {
    usePrefix(PREFIX_A);
    const { decodeSnapshot } = await import("@/lib/server/backup/format");
    const { restoreSnapshot } = await import("@/lib/server/backup/restore");
    const { getReferralById, saveReferral } = await import("@/lib/redis/store");
    const snap = decodeSnapshot(file, "kunci-uji");
    // Change a record after the backup: merge must keep the newer value.
    const target = snap.referrals.find((r) => r.userId === "BK1")!;
    const live = (await getReferralById(target.id))!;
    await saveReferral({ ...live, phoneNumber: "089999999999" });

    const sum = await restoreSnapshot(admin, snap, "merge");
    expect(sum.users).toEqual({ added: 0, existing: 2, conflicts: 0 });
    expect(sum.referrals).toEqual({ added: 0, existing: 4, conflicts: 0 });
    expect(sum.attempts.added).toBe(0);
    expect(sum.audit.added).toBe(0);
    expect(sum.settings).toEqual({ added: 0, existing: 1, conflicts: 0 });
    expect((await getReferralById(target.id))!.phoneNumber).toBe("089999999999");
  });

  it("merge into an empty database restores everything, rebuilds indexes and keeps pairs unique", async () => {
    usePrefix(PREFIX_B);
    const { decodeSnapshot } = await import("@/lib/server/backup/format");
    const { restoreSnapshot } = await import("@/lib/server/backup/restore");
    const { listMembers, submitSingle } = await import("@/lib/server/referrals");
    const { getUserByUsername, getUserByEmail } = await import("@/lib/redis/store");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const snap = decodeSnapshot(file, "kunci-uji");
    const auditCount = snap.audit.length;

    const sum = await restoreSnapshot(admin, snap, "merge");
    expect(sum.users.added).toBe(2);
    expect(sum.referrals.added).toBe(4);
    expect(sum.attempts.added).toBe(5);
    expect(sum.audit.added).toBe(auditCount);
    expect(sum.settings.added).toBe(1);

    expect((await getUserByUsername("bkstaff"))?.id).toBe(staff.userId);
    expect((await getUserByEmail("bkadmin@test.local"))?.id).toBe(admin.userId);
    const all = await listMembers(admin, { search: "BK", status: "all", pageSize: 50 });
    expect(all.rows).toHaveLength(4);
    expect(all.rows.find((r) => r.userId === "BK3")!.status).toBe("deleted");
    const mine = await listMembers(staff, { search: "BK", status: "active", pageSize: 50 });
    expect(mine.rows).toHaveLength(3);

    // Pair index rebuilt: the same UserID+Referral is still refused, including the soft-deleted one.
    const dupLive = await submitSingle(staff, { userId: "BK1", phoneNumber: "0811111111", referral: "REF1", idempotencyKey: `bk_dup1_${tag}` });
    expect(dupLive.summary.accepted).toBe(0);
    expect(dupLive.summary.duplicate).toBe(1);
    const dupDeleted = await submitSingle(staff, { userId: "BK3", phoneNumber: "0811111111", referral: "REF3", idempotencyKey: `bk_dup3_${tag}` });
    expect(dupDeleted.summary.duplicate).toBe(1);

    // New audit entries never reuse a restored id.
    const seq = Number(await getRedis().get(rk("audit:seq")));
    expect(seq).toBeGreaterThanOrEqual(Math.max(...snap.audit.map((a) => a.id)));
  });

  it("merge skips clashing accounts and the member data that would lose its owner", async () => {
    usePrefix(PREFIX_C);
    const { decodeSnapshot } = await import("@/lib/server/backup/format");
    const { restoreSnapshot } = await import("@/lib/server/backup/restore");
    const { createUserAtomic, getUserByUsername } = await import("@/lib/redis/store");
    const now = new Date().toISOString();
    const otherId = randomUUID();
    await createUserAtomic({ id: otherId, username: "bkstaff", email: null, fullName: "Orang Lain", role: "staff", isActive: true, passwordHash: "scrypt$x$y$z$aa$bb", createdAt: now, updatedAt: now });

    const sum = await restoreSnapshot(admin, decodeSnapshot(file, "kunci-uji"), "merge");
    expect(sum.users).toEqual({ added: 1, existing: 0, conflicts: 1 });
    expect(sum.referrals).toEqual({ added: 0, existing: 0, conflicts: 4 });
    expect((await getUserByUsername("bkstaff"))?.id).toBe(otherId);
  });

  it("replace requires the operator inside the backup, clears data but keeps the audit log", async () => {
    usePrefix(PREFIX_B);
    const { decodeSnapshot } = await import("@/lib/server/backup/format");
    const { restoreSnapshot } = await import("@/lib/server/backup/restore");
    const { submitSingle, listMembers } = await import("@/lib/server/referrals");
    const { writeAudit } = await import("@/lib/redis/store");
    const { getRedis, rk } = await import("@/lib/redis/client");
    const snap = decodeSnapshot(file, "kunci-uji");

    expect((await submitSingle(staff, { userId: "EXTRA1", phoneNumber: "0812345678", referral: "NEW", idempotencyKey: `bk_extra_${tag}` })).summary.accepted).toBe(1);
    await writeAudit({ actorId: admin.userId, action: "test.after_backup", entityType: "test", entityId: null });
    const auditBefore = await getRedis().zcard(rk("audit:ids"));

    const stranger: AnyAccess = { ...admin, userId: randomUUID() };
    await expect(restoreSnapshot(stranger, snap, "replace")).rejects.toMatchObject({ detail: "RESTORE_ACTOR_MISSING" });
    expect((await listMembers(admin, { search: "EXTRA", status: "all", pageSize: 10 })).rows).toHaveLength(1);

    const sum = await restoreSnapshot(admin, snap, "replace");
    expect(sum.referrals.added).toBe(4);
    expect(sum.users.added).toBe(2);
    expect((await listMembers(admin, { search: "EXTRA", status: "all", pageSize: 10 })).rows).toHaveLength(0);
    expect((await listMembers(admin, { search: "BK", status: "all", pageSize: 10 })).rows).toHaveLength(4);
    // Audit log is append-only: nothing removed, plus one entry for the restore itself.
    expect(await getRedis().zcard(rk("audit:ids"))).toBe(auditBefore + 1);
  });

  it("emails the Excel file and the .rmsdb file to every address in BACKUP_EMAIL_TO", async () => {
    usePrefix(PREFIX_A);
    const { SMTPServer } = await import("smtp-server");
    const received: { to: string[]; raw: string; user?: string }[] = [];
    const server = new SMTPServer({
      authOptional: false,
      allowInsecureAuth: true,
      disabledCommands: ["STARTTLS"],
      onAuth(auth, _session, cb) {
        if (auth.username === "robot@test.local" && auth.password === "apppass1234") cb(null, { user: auth.username });
        else cb(new Error("bad auth"));
      },
      onData(stream, session, cb) {
        let raw = "";
        stream.on("data", (c: Buffer) => (raw += c.toString("utf8")));
        stream.on("end", () => {
          received.push({ to: session.envelope.rcptTo.map((r) => r.address), raw, user: String(session.user) });
          cb();
        });
      },
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.server.address() as AddressInfo).port;
    Object.assign(process.env, {
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(port),
      SMTP_SECURE: "false",
      SMTP_USER: "robot@test.local",
      SMTP_PASS: "appp ass1 234",
      MAIL_FROM: '"Dentsweb System" <robot@test.local>',
      BACKUP_EMAIL_TO: "satu@test.local, dua@test.local, bukan-email",
      BACKUP_ENCRYPTION_KEY: "kunci-uji",
    });
    try {
      const { sendBackup, getBackupMeta } = await import("@/lib/server/backup/monitor");
      const res = await sendBackup({ reason: "manual", actorId: admin.userId });
      expect(res.recipients).toBe(2);
      expect(received).toHaveLength(1);
      const mail = received[0]!;
      expect(mail.user).toBe("robot@test.local");
      expect(mail.to.sort()).toEqual(["dua@test.local", "satu@test.local"]);
      expect(mail.raw).toContain(`${res.file}.xlsx`);
      expect(mail.raw).toContain(`${res.file}.rmsdb`);
      expect(mail.raw).toMatch(/Subject: =\?UTF-8|Subject: \[RMS\]/);
      expect(mail.raw).not.toContain("apppass1234");
      expect((await getBackupMeta()).lastReason).toBe("manual");
    } finally {
      for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "MAIL_FROM", "BACKUP_EMAIL_TO", "BACKUP_ENCRYPTION_KEY"]) delete process.env[k];
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it("sends one threshold email per level per month from the Upstash usage reading", async () => {
    usePrefix(PREFIX_A);
    const http = await import("node:http");
    let requests = 0;
    const api = http.createServer((req, res) => {
      requests++;
      if (req.headers.authorization !== `Basic ${Buffer.from("me@test.local:mgmt-key").toString("base64")}`) {
        res.writeHead(401).end();
        return;
      }
      res.setHeader("content-type", "application/json");
      if (req.url?.startsWith("/redis/stats/")) res.end(JSON.stringify({ total_monthly_requests: 412_000, total_monthly_bandwidth: 384_000_000, current_storage: 1_000_000 }));
      else res.end(JSON.stringify({ type: "free", db_disk_threshold: 268_435_456 }));
    });
    await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
    const { SMTPServer } = await import("smtp-server");
    let mails = 0;
    const smtp = new SMTPServer({ authOptional: true, disabledCommands: ["STARTTLS", "AUTH"], onData(s, _x, cb) { s.resume(); s.on("end", () => { mails++; cb(); }); } });
    await new Promise<void>((r) => smtp.listen(0, "127.0.0.1", r));
    Object.assign(process.env, {
      UPSTASH_API_BASE: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
      UPSTASH_MGMT_EMAIL: "me@test.local",
      UPSTASH_MGMT_API_KEY: "mgmt-key",
      UPSTASH_DATABASE_ID: "db-123",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String((smtp.server.address() as AddressInfo).port),
      SMTP_SECURE: "false",
      MAIL_FROM: "robot@test.local",
      BACKUP_EMAIL_TO: "satu@test.local",
      BACKUP_INTERVAL_DAYS: "0",
    });
    try {
      const { runUsageCheck } = await import("@/lib/server/backup/monitor");
      const first = await runUsageCheck("cron");
      expect(first.usage).toBe("ok");
      expect(first.sent).toBe(true);
      expect(first.newLevels).toEqual([{ metric: "commands", level: 80 }]);
      const second = await runUsageCheck("cron");
      expect(second.sent).toBe(false);
      expect(mails).toBe(1);
      expect(requests).toBeGreaterThanOrEqual(4);
    } finally {
      for (const k of ["UPSTASH_API_BASE", "UPSTASH_MGMT_EMAIL", "UPSTASH_MGMT_API_KEY", "UPSTASH_DATABASE_ID", "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "MAIL_FROM", "BACKUP_EMAIL_TO", "BACKUP_INTERVAL_DAYS"]) delete process.env[k];
      await new Promise<void>((r) => smtp.close(() => r()));
      await new Promise<void>((r) => api.close(() => r()));
    }
  });
});
