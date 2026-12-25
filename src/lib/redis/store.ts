import "server-only";
import { getRedis, rk } from "./client";
import type { Json } from "@/types/json";

export type Role = "superadmin" | "staff";
export type AttemptStatus = "accepted" | "duplicate" | "invalid" | "failed";

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRecord {
  id: string;
  userId: string;
  phoneNumber: string;
  referralCode: string;
  userIdNormalized: string;
  referralNormalized: string;
  createdBy: string;
  createdByName: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
}

export interface AttemptRecord {
  id: string;
  staffId: string;
  batchId: string;
  rowNumber: number;
  userIdNormalized: string | null;
  referralNormalized: string | null;
  referralId: string | null;
  status: AttemptStatus;
  errorCode: string | null;
  createdAt: string;
}

export interface AuditRecord {
  id: number;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValues: Json | null;
  newValues: Json | null;
  metadata: Json;
  createdAt: string;
}

export function parseJson<T>(val: unknown): T | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return val as T;
}

/** Pair key uses ASCII unit separator (0x1f), impossible in valid UserID/Referral. */
export function pairKey(userIdNorm: string, referralNorm: string): string {
  return rk(`pair:${userIdNorm}\u001f${referralNorm}`);
}

export async function getUserById(id: string): Promise<UserRecord | null> {
  const raw = await getRedis().get(rk(`user:${id}`));
  return parseJson<UserRecord>(raw);
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const id = await getRedis().get<string>(rk(`user_email:${email.trim().toLowerCase()}`));
  if (!id) return null;
  return getUserById(String(id));
}

export async function getAllUsers(): Promise<UserRecord[]> {
  const redis = getRedis();
  const ids = await redis.smembers<string[]>(rk("users"));
  if (!ids.length) return [];
  const raw = await redis.mget<unknown[]>(...ids.map((id) => rk(`user:${id}`)));
  return raw.map((r) => parseJson<UserRecord>(r)).filter((u): u is UserRecord => u !== null);
}

export async function getUsersMap(ids: string[]): Promise<Map<string, UserRecord>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, UserRecord>();
  if (!unique.length) return map;
  const raw = await getRedis().mget<unknown[]>(...unique.map((id) => rk(`user:${id}`)));
  for (const r of raw) {
    const u = parseJson<UserRecord>(r);
    if (u) map.set(u.id, u);
  }
  return map;
}

/**
 * Atomically creates a user if email is not yet registered.
 * Returns false if the email is already taken.
 */
const CREATE_USER_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  return 0
end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SADD', KEYS[3], ARGV[1])
return 1
`;

export async function createUserAtomic(user: UserRecord): Promise<boolean> {
  const res = await getRedis().eval(
    CREATE_USER_LUA,
    [rk(`user_email:${user.email.toLowerCase()}`), rk(`user:${user.id}`), rk("users")],
    [user.id, JSON.stringify(user)],
  );
  return Number(res) === 1;
}

export async function saveUser(user: UserRecord): Promise<void> {
  await getRedis().set(rk(`user:${user.id}`), JSON.stringify(user));
}

/**
 * Atomically inserts a referral ONLY if (userIdNormalized, referralNormalized) does not exist.
 * Soft-deleted rows keep their pair key, so they remain reserved.
 */
const INSERT_REFERRAL_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  return 0
end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], ARGV[2])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]), ARGV[1])
redis.call('ZADD', KEYS[4], tonumber(ARGV[3]), ARGV[1])
return 1
`;

export async function insertReferralAtomic(rec: ReferralRecord, scoreMs: number): Promise<boolean> {
  const res = await getRedis().eval(
    INSERT_REFERRAL_LUA,
    [
      pairKey(rec.userIdNormalized, rec.referralNormalized),
      rk(`ref:${rec.id}`),
      rk("refs:all"),
      rk(`refs:owner:${rec.ownerId}`),
    ],
    [rec.id, JSON.stringify(rec), String(scoreMs)],
  );
  return Number(res) === 1;
}

/**
 * Atomically updates a referral, enforcing pair uniqueness and CAS on updatedAt.
 * Returns: 1 = ok, 0 = duplicate pair, -1 = concurrent conflict.
 */
const UPDATE_REFERRAL_LUA = `
local oldPair = KEYS[1]
local newPair = KEYS[2]
local refKey = KEYS[3]
local curRaw = redis.call('GET', refKey)
if not curRaw then return -1 end
local cur = cjson.decode(curRaw)
if cur['updatedAt'] ~= ARGV[3] then return -1 end
if oldPair ~= newPair then
  if redis.call('EXISTS', newPair) == 1 then
    return 0
  end
  if redis.call('GET', oldPair) == ARGV[1] then
    redis.call('DEL', oldPair)
  end
  redis.call('SET', newPair, ARGV[1])
end
redis.call('SET', refKey, ARGV[2])
return 1
`;

export async function updateReferralAtomic(oldRec: ReferralRecord, newRec: ReferralRecord): Promise<number> {
  const res = await getRedis().eval(
    UPDATE_REFERRAL_LUA,
    [
      pairKey(oldRec.userIdNormalized, oldRec.referralNormalized),
      pairKey(newRec.userIdNormalized, newRec.referralNormalized),
      rk(`ref:${newRec.id}`),
    ],
    [newRec.id, JSON.stringify(newRec), oldRec.updatedAt],
  );
  return Number(res);
}

/**
 * Atomically transfers referral ownership between owner ZSET indexes with CAS on ownerId & updatedAt.
 */
const TRANSFER_REFERRAL_LUA = `
local curRaw = redis.call('GET', KEYS[1])
if not curRaw then return 0 end
local cur = cjson.decode(curRaw)
if cur['ownerId'] ~= ARGV[4] or cur['updatedAt'] ~= ARGV[5] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZREM', KEYS[2], ARGV[1])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]), ARGV[1])
return 1
`;

export async function transferReferralAtomic(oldRec: ReferralRecord, updated: ReferralRecord): Promise<boolean> {
  const scoreMs = Date.parse(updated.createdAt);
  const res = await getRedis().eval(
    TRANSFER_REFERRAL_LUA,
    [rk(`ref:${updated.id}`), rk(`refs:owner:${oldRec.ownerId}`), rk(`refs:owner:${updated.ownerId}`)],
    [updated.id, JSON.stringify(updated), String(scoreMs), oldRec.ownerId, oldRec.updatedAt],
  );
  return Number(res) === 1;
}

const SAVE_REFERRAL_CAS_LUA = `
local curRaw = redis.call('GET', KEYS[1])
if not curRaw then return 0 end
local cur = cjson.decode(curRaw)
if cur['updatedAt'] ~= ARGV[2] then return 0 end
redis.call('SET', KEYS[1], ARGV[1])
return 1
`;

export async function saveReferralCas(oldUpdatedAt: string, updated: ReferralRecord): Promise<boolean> {
  const res = await getRedis().eval(SAVE_REFERRAL_CAS_LUA, [rk(`ref:${updated.id}`)], [JSON.stringify(updated), oldUpdatedAt]);
  return Number(res) === 1;
}

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

export async function releaseLock(lockKey: string, lockToken: string): Promise<void> {
  await getRedis().eval(RELEASE_LOCK_LUA, [lockKey], [lockToken]);
}

export async function getReferralById(id: string): Promise<ReferralRecord | null> {
  const raw = await getRedis().get(rk(`ref:${id}`));
  return parseJson<ReferralRecord>(raw);
}

export async function saveReferral(rec: ReferralRecord): Promise<void> {
  await getRedis().set(rk(`ref:${rec.id}`), JSON.stringify(rec));
}

export async function getReferralsByIds(ids: string[]): Promise<ReferralRecord[]> {
  if (!ids.length) return [];
  const redis = getRedis();
  const out: ReferralRecord[] = [];
  // Chunk MGET to stay comfortably under request size limits.
  for (let i = 0; i < ids.length; i += 200) {
    const slice = ids.slice(i, i + 200);
    const raw = await redis.mget<unknown[]>(...slice.map((id) => rk(`ref:${id}`)));
    for (const r of raw) {
      const rec = parseJson<ReferralRecord>(r);
      if (rec) out.push(rec);
    }
  }
  return out;
}

export async function getAttemptsByIds(ids: string[]): Promise<AttemptRecord[]> {
  if (!ids.length) return [];
  const redis = getRedis();
  const out: AttemptRecord[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const slice = ids.slice(i, i + 200);
    const raw = await redis.mget<unknown[]>(...slice.map((id) => rk(`attempt:${id}`)));
    for (const r of raw) {
      const rec = parseJson<AttemptRecord>(r);
      if (rec) out.push(rec);
    }
  }
  return out;
}

/** Append-only audit log writer with monotonic integer ID (avoids Lua cjson round-trip). */
export async function writeAudit(input: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValues?: Json | null;
  newValues?: Json | null;
  metadata?: Json;
}): Promise<number> {
  const redis = getRedis();
  const id = Number(await redis.incr(rk("audit:seq")));
  const record: AuditRecord = {
    id,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    oldValues: input.oldValues ?? null,
    newValues: input.newValues ?? null,
    metadata: input.metadata ?? {},
    createdAt: new Date().toISOString(),
  };
  await Promise.all([
    redis.set(rk(`audit:${id}`), JSON.stringify(record)),
    redis.zadd(rk("audit:ids"), { score: id, member: String(id) }),
  ]);
  return id;
}
