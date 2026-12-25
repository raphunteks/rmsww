import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import { BackupFileError, backupBaseName, decodeSnapshot, encodeSnapshot, isEncrypted, type Snapshot } from "@/lib/server/backup/format";
import { alertLevels, formatBytes, reachedLevel, toMetric } from "@/lib/server/backup/levels";

const now = "2026-12-25T09:54:00.000Z";

function sample(): Snapshot {
  return {
    format: "rms-backup",
    version: 1,
    createdAt: now,
    users: [
      { id: "u1", username: "admin", email: "admin@uji.local", fullName: "Andi Pratama", role: "superadmin", isActive: true, passwordHash: "scrypt$16384$8$1$aa$bb", createdAt: now, updatedAt: now },
    ],
    referrals: [
      {
        id: "r1", userId: "USR1", phoneNumber: "0812000001", referralCode: "MKS-1", userIdNormalized: "USR1", referralNormalized: "MKS-1",
        createdBy: "u1", createdByName: "Andi Pratama", ownerId: "u1", createdAt: now, updatedAt: now, deletedAt: null, deletedBy: null,
      },
    ],
    attempts: [],
    audit: [{ id: 1, actorId: "u1", action: "auth.login", entityType: "user", entityId: "u1", oldValues: null, newValues: null, metadata: {}, createdAt: now }],
    settings: { page_size: "25" },
  };
}

function reason(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    return e instanceof BackupFileError ? e.reason : "OTHER";
  }
  return "NONE";
}

describe("backup file format (.rmsdb)", () => {
  it("round-trips a plain snapshot and keeps leading zeros in phone numbers", () => {
    const buf = encodeSnapshot(sample());
    expect(isEncrypted(buf)).toBe(false);
    const back = decodeSnapshot(buf);
    expect(back).toEqual(sample());
    expect(back.referrals[0]!.phoneNumber).toBe("0812000001");
  });

  it("encrypts with a key and refuses to open without it or with a wrong one", () => {
    const buf = encodeSnapshot(sample(), "kunci-rahasia-uji");
    expect(isEncrypted(buf)).toBe(true);
    expect(buf.includes(Buffer.from("scrypt$"))).toBe(false);
    expect(decodeSnapshot(buf, "kunci-rahasia-uji")).toEqual(sample());
    expect(reason(() => decodeSnapshot(buf))).toBe("KEY_REQUIRED");
    expect(reason(() => decodeSnapshot(buf, "kunci-lain"))).toBe("KEY_WRONG");
  });

  it("detects tampering of an encrypted file", () => {
    const buf = encodeSnapshot(sample(), "k");
    buf[buf.length - 1] = buf[buf.length - 1]! ^ 0xff;
    expect(reason(() => decodeSnapshot(buf, "k"))).toBe("KEY_WRONG");
  });

  it("rejects files that are not RMS backups or do not match the schema", () => {
    expect(reason(() => decodeSnapshot(Buffer.from("PK\u0003\u0004 not a backup")))).toBe("NOT_RMSDB");
    const header = Buffer.from([0x52, 0x4d, 0x53, 0x44, 0x42, 1, 0]);
    expect(reason(() => decodeSnapshot(Buffer.concat([header, Buffer.from("garbage")])))).toBe("CORRUPT");
    const wrong = Buffer.concat([header, gzipSync(Buffer.from(JSON.stringify({ format: "rms-backup", version: 1, users: "x" })))]);
    expect(reason(() => decodeSnapshot(wrong))).toBe("SCHEMA");
    const v2 = Buffer.from(encodeSnapshot(sample()));
    v2[5] = 2;
    expect(reason(() => decodeSnapshot(v2))).toBe("VERSION");
  });

  it("refuses snapshots that decompress beyond the size cap", () => {
    const header = Buffer.from([0x52, 0x4d, 0x53, 0x44, 0x42, 1, 0]);
    const bomb = Buffer.concat([header, gzipSync(Buffer.alloc(70 * 1024 * 1024, 0x20))]);
    expect(reason(() => decodeSnapshot(bomb))).toBe("TOO_LARGE");
  });

  it("names files by UTC time", () => {
    expect(backupBaseName(new Date(now))).toBe("rms-backup-20261225-0954");
  });
});

describe("usage levels", () => {
  it("builds levels from the threshold", () => {
    expect(alertLevels(80)).toEqual([80, 90, 95]);
    expect(alertLevels(92)).toEqual([92, 95]);
    expect(alertLevels(97)).toEqual([97]);
  });

  it("finds the highest level reached", () => {
    const levels = alertLevels(80);
    expect(reachedLevel(79.9, levels)).toBeNull();
    expect(reachedLevel(80, levels)).toBe(80);
    expect(reachedLevel(93.4, levels)).toBe(90);
    expect(reachedLevel(120, levels)).toBe(95);
  });

  it("computes percent with one decimal", () => {
    expect(toMetric("commands", 12_000, 500_000).percent).toBe(2.4);
    expect(toMetric("storage", 0, 0).limit).toBe(1);
    expect(formatBytes(384_000_000)).toBe("384 MB");
    expect(formatBytes(1_500)).toBe("1.5 KB");
  });
});
