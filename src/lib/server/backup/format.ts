import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";

/**
 * The ".rmsdb" file: a gzip-compressed JSON snapshot of the RMS database, optionally
 * encrypted with AES-256-GCM.
 *
 *   bytes 0-4  "RMSDB"
 *   byte  5    format version (1)
 *   byte  6    0 = plain gzip, 1 = encrypted
 *   encrypted: salt(16) | iv(12) | tag(16) | ciphertext(gzip(json))
 *   plain:     gzip(json)
 *
 * Kept free of server-only imports so it can be unit tested directly.
 */

export const RMSDB_EXT = ".rmsdb";
const MAGIC = Buffer.from("RMSDB", "ascii");
const VERSION = 1;
/** A decompressed snapshot larger than this is refused (zip-bomb guard). */
export const MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024;

const iso = z.string().min(10).max(40);
const nullableStr = z.string().max(400).nullish().transform((v) => v ?? null);
const nullableIso = iso.nullish().transform((v) => v ?? null);
const nullableUnknown = z.unknown().nullish().transform((v) => v ?? null);

export const userSchema = z.object({
  id: z.string().min(1).max(64),
  username: z.string().max(64).nullable().optional().transform((v) => v ?? null),
  email: z.string().max(254).nullable().optional().transform((v) => v ?? null),
  fullName: z.string().max(200),
  role: z.enum(["superadmin", "staff"]),
  isActive: z.boolean(),
  passwordHash: z.string().min(10).max(400),
  createdAt: iso,
  updatedAt: iso,
});

export const referralSchema = z.object({
  id: z.string().min(1).max(64),
  userId: z.string().max(200),
  phoneNumber: z.string().max(40),
  referralCode: z.string().max(200),
  userIdNormalized: z.string().min(1).max(200),
  referralNormalized: z.string().min(1).max(200),
  createdBy: z.string().max(64),
  createdByName: z.string().max(200),
  ownerId: z.string().min(1).max(64),
  createdAt: iso,
  updatedAt: iso,
  deletedAt: nullableIso,
  deletedBy: nullableStr,
});

export const attemptSchema = z.object({
  id: z.string().min(1).max(64),
  staffId: z.string().max(64),
  batchId: z.string().max(200),
  rowNumber: z.number().int(),
  userIdNormalized: nullableStr,
  referralNormalized: nullableStr,
  referralId: nullableStr,
  status: z.enum(["accepted", "duplicate", "invalid", "failed"]),
  errorCode: nullableStr,
  createdAt: iso,
});

export const auditSchema = z.object({
  id: z.number().int().positive(),
  actorId: nullableStr,
  action: z.string().max(120),
  entityType: z.string().max(120),
  entityId: nullableStr,
  oldValues: nullableUnknown,
  newValues: nullableUnknown,
  metadata: z.unknown().optional().transform((v) => v ?? {}),
  createdAt: iso,
});

export const snapshotSchema = z.object({
  format: z.literal("rms-backup"),
  version: z.literal(1),
  createdAt: iso,
  app: z.string().max(200).optional(),
  counts: z.record(z.string(), z.number()).optional(),
  users: z.array(userSchema),
  referrals: z.array(referralSchema),
  attempts: z.array(attemptSchema),
  audit: z.array(auditSchema),
  settings: z.record(z.string().max(100), z.string().max(1000)),
});

export type Snapshot = z.infer<typeof snapshotSchema>;

export class BackupFileError extends Error {
  constructor(public readonly reason: "NOT_RMSDB" | "VERSION" | "KEY_REQUIRED" | "KEY_WRONG" | "CORRUPT" | "TOO_LARGE" | "SCHEMA") {
    super(reason);
    this.name = "BackupFileError";
  }
}

function deriveKey(secret: string, salt: Buffer): Buffer {
  return scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
}

export function encodeSnapshot(snapshot: Snapshot, encryptionKey?: string): Buffer {
  const gz = gzipSync(Buffer.from(JSON.stringify(snapshot), "utf8"), { level: 9 });
  if (!encryptionKey) return Buffer.concat([MAGIC, Buffer.from([VERSION, 0]), gz]);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(encryptionKey, salt), iv);
  cipher.setAAD(Buffer.concat([MAGIC, Buffer.from([VERSION, 1])]));
  const body = Buffer.concat([cipher.update(gz), cipher.final()]);
  return Buffer.concat([MAGIC, Buffer.from([VERSION, 1]), salt, iv, cipher.getAuthTag(), body]);
}

export function isEncrypted(buf: Buffer): boolean {
  return buf.length > 7 && buf.subarray(0, 5).equals(MAGIC) && buf[6] === 1;
}

export function decodeSnapshot(buf: Buffer, encryptionKey?: string): Snapshot {
  if (buf.length < 8 || !buf.subarray(0, 5).equals(MAGIC)) throw new BackupFileError("NOT_RMSDB");
  if (buf[5] !== VERSION) throw new BackupFileError("VERSION");
  let gz: Buffer;
  if (buf[6] === 1) {
    if (!encryptionKey) throw new BackupFileError("KEY_REQUIRED");
    if (buf.length < 7 + 16 + 12 + 16 + 1) throw new BackupFileError("CORRUPT");
    const salt = buf.subarray(7, 23);
    const iv = buf.subarray(23, 35);
    const tag = buf.subarray(35, 51);
    try {
      const decipher = createDecipheriv("aes-256-gcm", deriveKey(encryptionKey, salt), iv);
      decipher.setAAD(buf.subarray(0, 7));
      decipher.setAuthTag(tag);
      gz = Buffer.concat([decipher.update(buf.subarray(51)), decipher.final()]);
    } catch {
      throw new BackupFileError("KEY_WRONG");
    }
  } else if (buf[6] === 0) {
    gz = buf.subarray(7);
  } else {
    throw new BackupFileError("CORRUPT");
  }
  let json: string;
  try {
    json = gunzipSync(gz, { maxOutputLength: MAX_SNAPSHOT_BYTES }).toString("utf8");
  } catch (e) {
    if (e instanceof RangeError || (e as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new BackupFileError("TOO_LARGE");
    throw new BackupFileError("CORRUPT");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new BackupFileError("CORRUPT");
  }
  const res = snapshotSchema.safeParse(parsed);
  if (!res.success) throw new BackupFileError("SCHEMA");
  return res.data;
}


/** rms-backup-20261225-1754 (UTC) */
export function backupBaseName(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `rms-backup-${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}`;
}
