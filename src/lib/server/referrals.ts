import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getRedis, rk } from "@/lib/redis/client";
import {
  DELETED_ACCOUNT_LABEL,
  getReferralById,
  getReferralsByIds,
  getUserById,
  getUsersMap,
  insertReferralAtomic,
  parseJson,
  releaseLock,
  saveReferralCas,
  transferReferralAtomic,
  updateReferralAtomic,
  writeAudit,
  type AttemptRecord,
  type ReferralRecord,
  type UserRecord,
} from "@/lib/redis/store";
import type { Access } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import {
  HARD_BULK_LIMIT,
  idempotencyKeySchema,
  normalizeKey,
  phoneError,
  textFieldError,
} from "@/lib/validation/referral";
import { getSettings } from "./stats";
import { limit } from "./ratelimit";

export type RowStatus = "accepted" | "duplicate" | "invalid" | "failed";
export interface RowResult {
  row: number;
  status: RowStatus;
  errorCode?: string;
}
export interface BatchSummary {
  total: number;
  accepted: number;
  duplicate: number;
  invalid: number;
  failed: number;
}
export interface BatchResult {
  batchId: string;
  replayed: boolean;
  results: RowResult[];
  summary: BatchSummary;
}

interface StoredBatch {
  batchId: string;
  staffId: string;
  idempotencyKey: string;
  payloadHash: string;
  source: "single" | "bulk";
  status: "completed";
  results: RowResult[];
  summary: BatchSummary;
  createdAt: string;
  completedAt: string;
}

async function requireLiveActive(access: Access, role?: "superadmin"): Promise<UserRecord> {
  const user = await getUserById(access.userId);
  if (!user) throw new AppError("FORBIDDEN");
  if (!user.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (role && user.role !== role) throw new AppError("FORBIDDEN");
  return user;
}

/** Only the canonical fields are forwarded; any actor/owner fields are dropped. */
function pickRow(row: unknown) {
  if (!row || typeof row !== "object") return row;
  const r = row as Record<string, unknown>;
  return { userId: r.userId, phoneNumber: r.phoneNumber, referral: r.referral };
}

function referralSnapshot(r: ReferralRecord) {
  return {
    userId: r.userId,
    phoneNumber: r.phoneNumber,
    referral: r.referralCode,
    ownerId: r.ownerId,
    deletedAt: r.deletedAt,
  };
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processSubmission(
  access: Access,
  rawRows: unknown[],
  idempotencyKey: string,
  source: "single" | "bulk",
): Promise<BatchResult> {
  const profile = await requireLiveActive(access);

  if (!idempotencyKeySchema.safeParse(idempotencyKey).success) {
    throw new AppError("INVALID_INPUT", "IDEMPOTENCY_KEY_INVALID");
  }
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new AppError("INVALID_INPUT", "ROWS_EMPTY");
  }
  if (source === "single" && rawRows.length !== 1) {
    throw new AppError("INVALID_INPUT", "ROWS_INVALID");
  }

  const settings = await getSettings();
  const bulkLimit = Math.min(Math.max(settings.bulkLimit, 1), HARD_BULK_LIMIT);
  if (rawRows.length > bulkLimit) {
    throw new AppError("INVALID_INPUT", "BATCH_TOO_LARGE");
  }

  const canonicalRows = rawRows.map(pickRow);
  const serialized = JSON.stringify(canonicalRows);
  if (Buffer.byteLength(serialized, "utf8") > 512 * 1024) {
    throw new AppError("INVALID_INPUT", "PAYLOAD_TOO_LARGE");
  }

  // Phone is included in payload hash (never in unique key).
  const payloadHash = createHash("sha256").update(`${source}:${serialized}`).digest("hex");

  const redis = getRedis();
  const batchKey = rk(`batch:${profile.id}:${idempotencyKey}`);
  const lockKey = rk(`batch_lock:${profile.id}:${idempotencyKey}`);

  const checkExisting = async (): Promise<BatchResult | null> => {
    const existing = parseJson<StoredBatch>(await redis.get(batchKey));
    if (!existing) return null;
    if (existing.payloadHash !== payloadHash) {
      throw new AppError("IDEMPOTENCY_CONFLICT");
    }
    return {
      batchId: existing.batchId,
      replayed: true,
      results: existing.results,
      summary: existing.summary,
    };
  };

  const replayed = await checkExisting();
  if (replayed) return replayed;

  // Acquire lock so concurrent retries with the same key serialize (90s TTL for 500-row batches).
  const lockToken = randomUUID();
  let acquired = (await redis.set(lockKey, lockToken, { nx: true, ex: 90 })) === "OK";
  if (!acquired) {
    for (let attempt = 0; attempt < 25; attempt++) {
      await sleep(80);
      const hit = await checkExisting();
      if (hit) return hit;
      acquired = (await redis.set(lockKey, lockToken, { nx: true, ex: 90 })) === "OK";
      if (acquired) break;
    }
    if (!acquired) {
      const hit = await checkExisting();
      if (hit) return hit;
      throw new AppError("IDEMPOTENCY_CONFLICT");
    }
    const afterLock = await checkExisting();
    if (afterLock) {
      await releaseLock(lockKey, lockToken);
      return afterLock;
    }
  }

  try {
    // Distributed rate limit (cannot be bypassed).
    await limit(`submit:${profile.id}`, settings.submitRatePerMinute, 60);

    const batchId = randomUUID();
    const label = profile.fullName.trim() || profile.username || profile.email?.split("@")[0] || "Staff";
    const results: RowResult[] = [];
    let accepted = 0;
    let duplicate = 0;
    let invalid = 0;

    const attemptsToSave: AttemptRecord[] = [];
    const baseMs = Date.now();

    for (let idx = 0; idx < canonicalRows.length; idx++) {
      const rowNum = idx + 1;
      const row = canonicalRows[idx];
      let err: string | null = null;
      let userId: string | null = null;
      let phoneNumber: string | null = null;
      let referral: string | null = null;

      if (!row || typeof row !== "object") {
        err = "ROW_INVALID";
      } else {
        const obj = row as Record<string, unknown>;
        if (typeof obj.userId === "string") userId = obj.userId;
        if (typeof obj.phoneNumber === "string") phoneNumber = obj.phoneNumber;
        if (typeof obj.referral === "string") referral = obj.referral;
        err = textFieldError("USER_ID", userId) ?? phoneError(phoneNumber) ?? textFieldError("REFERRAL", referral);
      }

      let status: RowStatus;
      let referralId: string | null = null;
      let userIdNorm: string | null = null;
      let referralNorm: string | null = null;
      const rowTimeMs = baseMs + idx;
      const rowIso = new Date(rowTimeMs).toISOString();

      if (err) {
        status = "invalid";
        invalid += 1;
      } else {
        const trimmedUser = userId!.replace(/^ +| +$/g, "");
        const trimmedPhone = phoneNumber!.replace(/^ +| +$/g, "");
        const trimmedRef = referral!.replace(/^ +| +$/g, "");
        userIdNorm = normalizeKey(trimmedUser);
        referralNorm = normalizeKey(trimmedRef);

        const newId = randomUUID();
        const rec: ReferralRecord = {
          id: newId,
          userId: trimmedUser,
          phoneNumber: trimmedPhone,
          referralCode: trimmedRef,
          userIdNormalized: userIdNorm,
          referralNormalized: referralNorm,
          createdBy: profile.id,
          createdByName: label,
          ownerId: profile.id,
          createdAt: rowIso,
          updatedAt: rowIso,
          deletedAt: null,
          deletedBy: null,
        };

        const inserted = await insertReferralAtomic(rec, rowTimeMs);
        if (!inserted) {
          status = "duplicate";
          err = "DUPLICATE_REFERRAL";
          duplicate += 1;
        } else {
          status = "accepted";
          referralId = newId;
          accepted += 1;
        }
      }

      attemptsToSave.push({
        id: randomUUID(),
        staffId: profile.id,
        batchId,
        rowNumber: rowNum,
        userIdNormalized: status !== "invalid" ? userIdNorm : null,
        referralNormalized: status !== "invalid" ? referralNorm : null,
        referralId,
        status,
        errorCode: err,
        createdAt: rowIso,
      });

      results.push(err ? { row: rowNum, status, errorCode: err } : { row: rowNum, status });
    }

    // Persist submission attempts in pipeline batches (no phone numbers stored here).
    for (let i = 0; i < attemptsToSave.length; i += 100) {
      const pipe = redis.pipeline();
      for (const a of attemptsToSave.slice(i, i + 100)) {
        const ms = Date.parse(a.createdAt);
        pipe.set(rk(`attempt:${a.id}`), JSON.stringify(a));
        pipe.zadd(rk("attempts:all"), { score: ms, member: a.id });
        pipe.zadd(rk(`attempts:staff:${profile.id}`), { score: ms, member: a.id });
      }
      await pipe.exec();
    }

    const nowIso = new Date().toISOString();
    const summary: BatchSummary = {
      total: canonicalRows.length,
      accepted,
      duplicate,
      invalid,
      failed: 0,
    };

    const stored: StoredBatch = {
      batchId,
      staffId: profile.id,
      idempotencyKey,
      payloadHash,
      source,
      status: "completed",
      results,
      summary,
      createdAt: new Date(baseMs).toISOString(),
      completedAt: nowIso,
    };

    await redis.set(batchKey, JSON.stringify(stored));

    await writeAudit({
      actorId: profile.id,
      action: "referral.batch_submitted",
      entityType: "submission_batch",
      entityId: batchId,
      metadata: {
        source,
        total: canonicalRows.length,
        accepted,
        duplicate,
        invalid,
      },
    });

    return { batchId, replayed: false, results, summary };
  } finally {
    await releaseLock(lockKey, lockToken);
  }
}

export async function submitSingle(
  access: Access,
  input: { userId: string; phoneNumber: string; referral: string; idempotencyKey: string },
): Promise<BatchResult> {
  return processSubmission(
    access,
    [{ userId: input.userId, phoneNumber: input.phoneNumber, referral: input.referral }],
    input.idempotencyKey,
    "single",
  );
}

export async function submitBulk(access: Access, rows: unknown[], idempotencyKey: string): Promise<BatchResult> {
  if (rows.length === 0) throw new AppError("INVALID_INPUT", "ROWS_EMPTY");
  if (rows.length > HARD_BULK_LIMIT) throw new AppError("INVALID_INPUT", "BATCH_TOO_LARGE");
  return processSubmission(access, rows, idempotencyKey, "bulk");
}

export interface MemberRow {
  id: string;
  userId: string;
  phoneNumber: string;
  referral: string;
  createdByLabel: string;
  ownerId: string;
  ownerName: string | null;
  createdAt: string;
  updatedAt: string;
  status: "active" | "deleted";
}

export interface ListFilters {
  search?: string;
  status?: "active" | "deleted" | "all";
  ownerId?: string;
  from?: string; // ISO UTC inclusive
  to?: string; // ISO UTC exclusive
  cursor?: string;
  pageSize: number;
}

export function encodeCursor(row: { createdAt: string; id: string }) {
  return Buffer.from(`${row.createdAt}|${row.id}`).toString("base64url");
}

export function decodeCursor(cursor?: string): { createdAt: string; id: string } | null {
  if (!cursor) return null;
  try {
    const [createdAt, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt)) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/**
 * Keyset pagination on (createdAt desc, id desc).
 * Staff visibility is strictly forced to access.userId (never sees other staff data or phones).
 */
export async function listMembers(access: Access, f: ListFilters) {
  await requireLiveActive(access);
  const scopeOwner = access.role === "superadmin" ? f.ownerId : access.userId;
  const cursor = decodeCursor(f.cursor);

  const fromMs = f.from ? Date.parse(f.from) : Number.NaN;
  const toMs = f.to ? Date.parse(f.to) : Number.NaN;
  const minScore: number | "-inf" = Number.isFinite(fromMs) ? fromMs : "-inf";
  let maxScore: number | "+inf" = Number.isFinite(toMs) ? toMs - 1 : "+inf";
  if (cursor) {
    const cursorMs = Date.parse(cursor.createdAt);
    if (typeof maxScore === "number") maxScore = Math.min(maxScore, cursorMs);
    else maxScore = cursorMs;
  }

  const zsetKey = scopeOwner ? rk(`refs:owner:${scopeOwner}`) : rk("refs:all");
  const ids = await getRedis().zrange<string[]>(zsetKey, maxScore, minScore, { byScore: true, rev: true });

  const searchRaw = f.search?.slice(0, 128).trim() ?? "";
  const searchUpper = searchRaw ? normalizeKey(searchRaw) : "";
  const searchPhone = searchRaw;
  const statusFilter = f.status ?? "active";
  const want = f.pageSize + 1;

  const matched: ReferralRecord[] = [];
  for (let i = 0; i < ids.length && matched.length < want; i += 200) {
    const batch = await getReferralsByIds(ids.slice(i, i + 200));
    // Deterministic ordering by (createdAt desc, id desc) for identical timestamps
    batch.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
    for (const r of batch) {
      const rMs = Date.parse(r.createdAt);
      if (scopeOwner && r.ownerId !== scopeOwner) continue;
      if (statusFilter === "active" && r.deletedAt !== null) continue;
      if (statusFilter === "deleted" && r.deletedAt === null) continue;
      if (Number.isFinite(fromMs) && rMs < fromMs) continue;
      if (Number.isFinite(toMs) && rMs >= toMs) continue;
      if (cursor) {
        const cmpTime = Date.parse(r.createdAt) - Date.parse(cursor.createdAt);
        if (cmpTime > 0 || (cmpTime === 0 && r.id >= cursor.id)) continue;
      }
      if (searchRaw) {
        const hit =
          r.userIdNormalized.startsWith(searchUpper) ||
          r.referralNormalized.startsWith(searchUpper) ||
          r.phoneNumber.startsWith(searchPhone);
        if (!hit) continue;
      }
      matched.push(r);
      if (matched.length >= want) break;
    }
  }

  const hasMore = matched.length > f.pageSize;
  const page = hasMore ? matched.slice(0, f.pageSize) : matched;
  const ownerMap = await getUsersMap(page.map((r) => r.ownerId));

  const rows: MemberRow[] = page.map((r) => ({
    id: r.id,
    userId: r.userId,
    phoneNumber: r.phoneNumber,
    referral: r.referralCode,
    createdByLabel: r.createdByName,
    ownerId: r.ownerId,
    ownerName: ownerMap.get(r.ownerId)?.fullName ?? DELETED_ACCOUNT_LABEL,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    status: r.deletedAt ? "deleted" : "active",
  }));

  const last = rows[rows.length - 1];
  return { rows, nextCursor: hasMore && last ? encodeCursor(last) : null };
}

// ---- Superadmin mutations (all audited) ----
export async function adminUpdateMember(
  access: Access,
  id: string,
  v: { userId: string; phoneNumber: string; referral: string },
) {
  const actor = await requireLiveActive(access, "superadmin");
  const err = textFieldError("USER_ID", v.userId) ?? phoneError(v.phoneNumber) ?? textFieldError("REFERRAL", v.referral);
  if (err) throw new AppError("INVALID_INPUT", err);

  const oldRec = await getReferralById(id);
  if (!oldRec) throw new AppError("NOT_FOUND");

  const trimmedUser = v.userId.replace(/^ +| +$/g, "");
  const trimmedPhone = v.phoneNumber.replace(/^ +| +$/g, "");
  const trimmedRef = v.referral.replace(/^ +| +$/g, "");

  const newRec: ReferralRecord = {
    ...oldRec,
    userId: trimmedUser,
    phoneNumber: trimmedPhone,
    referralCode: trimmedRef,
    userIdNormalized: normalizeKey(trimmedUser),
    referralNormalized: normalizeKey(trimmedRef),
    updatedAt: new Date().toISOString(),
  };

  const ok = await updateReferralAtomic(oldRec, newRec);
  if (ok === 0) throw new AppError("DUPLICATE_REFERRAL");
  if (ok !== 1) throw new AppError("IDEMPOTENCY_CONFLICT");

  await writeAudit({
    actorId: actor.id,
    action: "referral.updated",
    entityType: "referral",
    entityId: id,
    oldValues: referralSnapshot(oldRec),
    newValues: referralSnapshot(newRec),
  });
}

export async function adminSoftDelete(access: Access, id: string) {
  const actor = await requireLiveActive(access, "superadmin");
  const oldRec = await getReferralById(id);
  if (!oldRec) throw new AppError("NOT_FOUND");
  if (oldRec.deletedAt !== null) throw new AppError("INVALID_INPUT", "ALREADY_DELETED");

  const now = new Date().toISOString();
  const newRec: ReferralRecord = {
    ...oldRec,
    deletedAt: now,
    deletedBy: actor.id,
    updatedAt: now,
  };
  const ok = await saveReferralCas(oldRec.updatedAt, newRec);
  if (!ok) throw new AppError("IDEMPOTENCY_CONFLICT");

  await writeAudit({
    actorId: actor.id,
    action: "referral.soft_deleted",
    entityType: "referral",
    entityId: id,
    oldValues: referralSnapshot(oldRec),
    newValues: referralSnapshot(newRec),
  });
}

export async function adminRestore(access: Access, id: string) {
  const actor = await requireLiveActive(access, "superadmin");
  const oldRec = await getReferralById(id);
  if (!oldRec) throw new AppError("NOT_FOUND");
  if (oldRec.deletedAt === null) throw new AppError("INVALID_INPUT", "NOT_DELETED");

  const newRec: ReferralRecord = {
    ...oldRec,
    deletedAt: null,
    deletedBy: null,
    updatedAt: new Date().toISOString(),
  };
  const ok = await saveReferralCas(oldRec.updatedAt, newRec);
  if (!ok) throw new AppError("IDEMPOTENCY_CONFLICT");

  await writeAudit({
    actorId: actor.id,
    action: "referral.restored",
    entityType: "referral",
    entityId: id,
    oldValues: referralSnapshot(oldRec),
    newValues: referralSnapshot(newRec),
  });
}

export const MEMBER_BULK_LIMIT = 200;
export interface BulkMemberResult {
  affected: number;
  skipped: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 1–200 unique, well-formed UUIDs (lower-cased). Anything else is rejected outright. */
function validateBulkIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MEMBER_BULK_LIMIT) {
    throw new AppError("INVALID_INPUT", "MEMBER_IDS_INVALID");
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    if (typeof raw !== "string" || !UUID_RE.test(raw)) throw new AppError("INVALID_INPUT", "MEMBER_IDS_INVALID");
    const id = raw.toLowerCase();
    if (seen.has(id)) throw new AppError("INVALID_INPUT", "MEMBER_IDS_INVALID");
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Shared engine for bulk soft delete / restore. Each record is changed with the same
 * CAS-on-updatedAt write (`saveReferralCas`) as the single actions, so the stored record,
 * its index entries and the global UserID+Referral reservation are never touched: only
 * deletedAt/deletedBy/updatedAt change. Records already in the target state or missing are
 * skipped. A record that changes concurrently is re-read (bounded retries) and re-evaluated.
 */
async function bulkSetDeleted(access: Access, rawIds: unknown, target: "deleted" | "active"): Promise<BulkMemberResult> {
  const actor = await requireLiveActive(access, "superadmin");
  const ids = validateBulkIds(rawIds);

  const applyOne = async (id: string, initial: ReferralRecord | null): Promise<boolean> => {
    let oldRec = initial;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!oldRec) return false;
      const isDeleted = oldRec.deletedAt !== null;
      if ((target === "deleted") === isDeleted) return false;

      const now = new Date().toISOString();
      const newRec: ReferralRecord =
        target === "deleted"
          ? { ...oldRec, deletedAt: now, deletedBy: actor.id, updatedAt: now }
          : { ...oldRec, deletedAt: null, deletedBy: null, updatedAt: now };

      if (await saveReferralCas(oldRec.updatedAt, newRec)) {
        await writeAudit({
          actorId: actor.id,
          action: target === "deleted" ? "referral.soft_deleted" : "referral.restored",
          entityType: "referral",
          entityId: id,
          oldValues: referralSnapshot(oldRec),
          newValues: referralSnapshot(newRec),
          metadata: { bulk: true },
        });
        return true;
      }
      oldRec = await getReferralById(id);
    }
    return false;
  };

  const records = new Map((await getReferralsByIds(ids)).map((r) => [r.id, r]));
  let affected = 0;
  // Independent keys: process in small parallel chunks to bound request fan-out.
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20);
    const results = await Promise.all(chunk.map((id) => applyOne(id, records.get(id) ?? null)));
    affected += results.filter(Boolean).length;
  }
  return { affected, skipped: ids.length - affected };
}

/** Bulk version of `adminSoftDelete` (superadmin only). Pairs stay reserved. */
export async function adminBulkSoftDelete(access: Access, ids: string[]): Promise<BulkMemberResult> {
  return bulkSetDeleted(access, ids, "deleted");
}

/** Bulk version of `adminRestore` (superadmin only). */
export async function adminBulkRestore(access: Access, ids: string[]): Promise<BulkMemberResult> {
  return bulkSetDeleted(access, ids, "active");
}

export async function adminTransfer(access: Access, id: string, newOwnerId: string) {
  const actor = await requireLiveActive(access, "superadmin");
  const targetOwner = await getUserById(newOwnerId);
  if (!targetOwner || !targetOwner.isActive) {
    throw new AppError("INVALID_INPUT", "OWNER_INVALID");
  }
  const oldRec = await getReferralById(id);
  if (!oldRec) throw new AppError("NOT_FOUND");
  if (oldRec.ownerId === newOwnerId) {
    throw new AppError("INVALID_INPUT", "OWNER_UNCHANGED");
  }

  const newRec: ReferralRecord = {
    ...oldRec,
    ownerId: newOwnerId,
    updatedAt: new Date().toISOString(),
  };
  const ok = await transferReferralAtomic(oldRec, newRec);
  if (!ok) throw new AppError("IDEMPOTENCY_CONFLICT");

  await writeAudit({
    actorId: actor.id,
    action: "referral.transferred",
    entityType: "referral",
    entityId: id,
    oldValues: { ownerId: oldRec.ownerId },
    newValues: { ownerId: newRec.ownerId },
    metadata: { createdBy: oldRec.createdBy },
  });
}
