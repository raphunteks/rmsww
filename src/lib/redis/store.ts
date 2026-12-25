import "server-only";
import { getRedis, rk } from "./client";
import { AppError } from "@/lib/errors";
import type { Json } from "@/types/json";

/** Shown wherever a user id no longer resolves (account permanently deleted). */
export const DELETED_ACCOUNT_LABEL = "(akun dihapus)";

export type Role = "superadmin" | "staff";
export type AttemptStatus = "accepted" | "duplicate" | "invalid" | "failed";

export interface UserRecord {
  id: string;
  /** Staff login UserID (lowercase). Legacy records may lack it: normalized to null on read. */
  username: string | null;
  /** Optional since v1.3; unique when present. */
  email: string | null;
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

/** Fills defaults for legacy records (no username field) so callers always see null. */
function normalizeUser(u: UserRecord | null): UserRecord | null {
  if (!u) return null;
  return { ...u, username: u.username ?? null, email: u.email ?? null };
}

export const userKey = (id: string) => rk(`user:${id}`);
export const usernameKey = (username: string) => rk(`user_username:${username.trim().toLowerCase()}`);
export const emailKey = (email: string) => rk(`user_email:${email.trim().toLowerCase()}`);
/** Placeholder key passed to Lua when an index key is absent (never written). */
const NO_KEY = () => rk("__none__");

export async function getUserById(id: string): Promise<UserRecord | null> {
  const raw = await getRedis().get(userKey(id));
  return normalizeUser(parseJson<UserRecord>(raw));
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const id = await getRedis().get<string>(emailKey(email));
  if (!id) return null;
  const user = await getUserById(String(id));
  return user && user.email === email.trim().toLowerCase() ? user : null;
}

export async function getUserByUsername(username: string): Promise<UserRecord | null> {
  const id = await getRedis().get<string>(usernameKey(username));
  if (!id) return null;
  const user = await getUserById(String(id));
  return user && user.username === username.trim().toLowerCase() ? user : null;
}

export async function getAllUsers(): Promise<UserRecord[]> {
  const redis = getRedis();
  const ids = await redis.smembers<string[]>(rk("users"));
  if (!ids.length) return [];
  const raw = await redis.mget<unknown[]>(...ids.map((id) => userKey(id)));
  return raw.map((r) => normalizeUser(parseJson<UserRecord>(r))).filter((u): u is UserRecord => u !== null);
}

export async function getUsersMap(ids: string[]): Promise<Map<string, UserRecord>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, UserRecord>();
  if (!unique.length) return map;
  const raw = await getRedis().mget<unknown[]>(...unique.map((id) => userKey(id)));
  for (const r of raw) {
    const u = normalizeUser(parseJson<UserRecord>(r));
    if (u) map.set(u.id, u);
  }
  return map;
}

export type CreateUserResult = "ok" | "USERNAME_TAKEN" | "EMAIL_TAKEN";

/**
 * Atomically creates a user only if its username AND email (when present) are free.
 * KEYS: usernameKey|NO_KEY, emailKey|NO_KEY, user key, users set.
 * ARGV: id, json, hasUsername, hasEmail.
 */
const CREATE_USER_LUA = `
if ARGV[3] == '1' and redis.call('EXISTS', KEYS[1]) == 1 then return -1 end
if ARGV[4] == '1' and redis.call('EXISTS', KEYS[2]) == 1 then return -2 end
if ARGV[3] == '1' then redis.call('SET', KEYS[1], ARGV[1]) end
if ARGV[4] == '1' then redis.call('SET', KEYS[2], ARGV[1]) end
redis.call('SET', KEYS[3], ARGV[2])
redis.call('SADD', KEYS[4], ARGV[1])
return 1
`;

export async function createUserAtomic(user: UserRecord): Promise<CreateUserResult> {
  const username = user.username ? user.username.trim().toLowerCase() : null;
  const email = user.email ? user.email.trim().toLowerCase() : null;
  if (!username && !email) throw new AppError("INVALID_INPUT", "USERNAME_REQUIRED");
  const rec: UserRecord = { ...user, username, email };
  const res = Number(
    await getRedis().eval(
      CREATE_USER_LUA,
      [username ? usernameKey(username) : NO_KEY(), email ? emailKey(email) : NO_KEY(), userKey(user.id), rk("users")],
      [user.id, JSON.stringify(rec), username ? "1" : "0", email ? "1" : "0"],
    ),
  );
  if (res === -1) return "USERNAME_TAKEN";
  if (res === -2) return "EMAIL_TAKEN";
  return "ok";
}

/**
 * Saves profile fields of an EXISTING user. Never resurrects a deleted user and never
 * touches username/email, role, isActive or createdAt: identity and access fields are owned
 * by updateUserIdentityAtomic (which enforces index keys and the last-superadmin guard), so a
 * stale read here can never re-promote/re-activate an account or drift from its index keys.
 */
const SAVE_USER_LUA = `
local curRaw = redis.call('GET', KEYS[1])
if not curRaw then return 0 end
local cur = cjson.decode(curRaw)
local nxt = cjson.decode(ARGV[1])
nxt['username'] = cur['username']
nxt['email'] = cur['email']
nxt['role'] = cur['role']
nxt['isActive'] = cur['isActive']
nxt['createdAt'] = cur['createdAt']
redis.call('SET', KEYS[1], cjson.encode(nxt))
return 1
`;

export async function saveUser(user: UserRecord): Promise<boolean> {
  const res = await getRedis().eval(SAVE_USER_LUA, [userKey(user.id)], [JSON.stringify(user)]);
  return Number(res) === 1;
}

export type UpdateUserResult = "ok" | "USERNAME_TAKEN" | "EMAIL_TAKEN" | "NOT_FOUND" | "CONFLICT" | "LAST_SUPERADMIN";

/**
 * Lua helper: counts active superadmins among KEYS[from..#KEYS] (declared user keys),
 * excluding user `id`. Missing keys (deleted users) count as nothing, so a stale caller
 * list can only UNDER-count, which errs on the safe side.
 */
const COUNT_OTHER_SUPERS_LUA = `
local function countOtherSupers(from, id)
  local n = 0
  for i = from, #KEYS do
    local raw = redis.call('GET', KEYS[i])
    if raw then
      local u = cjson.decode(raw)
      if u['id'] ~= id and u['role'] == 'superadmin' and u['isActive'] == true then n = n + 1 end
    end
  end
  return n
end
`;

/**
 * Atomically updates a user record together with its username/email index keys.
 * CAS on updatedAt; frees old index keys only if they still point to this user.
 * If the change removes an ACTIVE SUPERADMIN (demote or deactivate), the script itself
 * verifies at least one other active superadmin remains among the declared user keys.
 * KEYS: user, oldUsername|NO_KEY, newUsername|NO_KEY, oldEmail|NO_KEY, newEmail|NO_KEY, ...all other user keys (guard)
 * ARGV: id, json, expectedUpdatedAt, hasOldU, hasNewU, hasOldE, hasNewE, guardProvided
 */
const UPDATE_USER_LUA =
  COUNT_OTHER_SUPERS_LUA +
  `
local curRaw = redis.call('GET', KEYS[1])
if not curRaw then return -3 end
local cur = cjson.decode(curRaw)
if cur['updatedAt'] ~= ARGV[3] then return -4 end
local id = ARGV[1]
local nxt = cjson.decode(ARGV[2])
local wasSuper = cur['role'] == 'superadmin' and cur['isActive'] == true
local staysSuper = nxt['role'] == 'superadmin' and nxt['isActive'] == true
if wasSuper and not staysSuper then
  if ARGV[8] ~= '1' then return -4 end
  if countOtherSupers(6, id) == 0 then return -5 end
end
if ARGV[5] == '1' and KEYS[3] ~= KEYS[2] then
  local owner = redis.call('GET', KEYS[3])
  if owner and owner ~= id then return -1 end
end
if ARGV[7] == '1' and KEYS[5] ~= KEYS[4] then
  local owner = redis.call('GET', KEYS[5])
  if owner and owner ~= id then return -2 end
end
if ARGV[4] == '1' and (ARGV[5] ~= '1' or KEYS[2] ~= KEYS[3]) and redis.call('GET', KEYS[2]) == id then
  redis.call('DEL', KEYS[2])
end
if ARGV[6] == '1' and (ARGV[7] ~= '1' or KEYS[4] ~= KEYS[5]) and redis.call('GET', KEYS[4]) == id then
  redis.call('DEL', KEYS[4])
end
if ARGV[5] == '1' then redis.call('SET', KEYS[3], id) end
if ARGV[7] == '1' then redis.call('SET', KEYS[5], id) end
redis.call('SET', KEYS[1], ARGV[2])
return 1
`;

/**
 * `guardUserIds`: ids of ALL users (read fresh by the caller, ideally under the staff lock).
 * Required whenever the update demotes/deactivates an active superadmin; the script refuses
 * such a change without it.
 */
export async function updateUserIdentityAtomic(old: UserRecord, updated: UserRecord, guardUserIds?: string[]): Promise<UpdateUserResult> {
  const oldU = old.username ?? null;
  const newU = updated.username ? updated.username.trim().toLowerCase() : null;
  const oldE = old.email ?? null;
  const newE = updated.email ? updated.email.trim().toLowerCase() : null;
  if (!newU && !newE) throw new AppError("INVALID_INPUT", "USERNAME_REQUIRED");
  const rec: UserRecord = { ...updated, username: newU, email: newE };
  const guardKeys = (guardUserIds ?? []).filter((uid) => uid !== old.id).map((uid) => userKey(uid));
  const res = Number(
    await getRedis().eval(
      UPDATE_USER_LUA,
      [
        userKey(old.id),
        oldU ? usernameKey(oldU) : NO_KEY(),
        newU ? usernameKey(newU) : NO_KEY(),
        oldE ? emailKey(oldE) : NO_KEY(),
        newE ? emailKey(newE) : NO_KEY(),
        ...guardKeys,
      ],
      [
        old.id,
        JSON.stringify(rec),
        old.updatedAt,
        oldU ? "1" : "0",
        newU ? "1" : "0",
        oldE ? "1" : "0",
        newE ? "1" : "0",
        guardUserIds ? "1" : "0",
      ],
    ),
  );
  switch (res) {
    case 1:
      return "ok";
    case -1:
      return "USERNAME_TAKEN";
    case -2:
      return "EMAIL_TAKEN";
    case -3:
      return "NOT_FOUND";
    case -5:
      return "LAST_SUPERADMIN";
    default:
      return "CONFLICT";
  }
}

/**
 * Moves one batch of referrals owned by a user to the transfer target and, once the owner
 * index is empty, deletes the user record, its index keys and set membership in the SAME
 * script. Because insertReferralAtomic refuses owners whose user key is gone, no referral can
 * ever end up owned by a deleted account.
 *
 * Every key the script touches is declared in KEYS (Upstash recommends this; it is also what
 * makes the script valid on clustered/multi-region setups). The caller reads the batch of
 * referral ids and the user's username/email first; the script re-verifies both (ZSCORE per
 * id, identity fields vs ARGV) so a concurrent change can only cause a retry, never a wrong write.
 * If the user is an ACTIVE SUPERADMIN, the script also verifies another active superadmin
 * remains among the declared guard keys.
 *
 * KEYS: 1 user, 2 refs:owner:<id>, 3 refs:owner:<target>, 4 user:<target>, 5 users,
 *       6 usernameKey|NO_KEY, 7 emailKey|NO_KEY, 8..7+n ref:<rid> (n = batch), then guard user keys
 * ARGV: 1 id, 2 targetId, 3 nowIso, 4 n, 5 expectedUsername|'', 6 expectedEmail|'', 7..6+n rid
 * Returns {moved, done(0|1), status}: 1 ok | -1 user missing | -2 target invalid |
 *         -3 last superadmin | -4 identity changed (re-read and retry)
 */
const DELETE_USER_BATCH_LUA =
  COUNT_OTHER_SUPERS_LUA +
  `
local id = ARGV[1]
local tid = ARGV[2]
local n = tonumber(ARGV[4])
local targetRaw = redis.call('GET', KEYS[4])
if not targetRaw then return {0, 0, -2} end
local target = cjson.decode(targetRaw)
if target['isActive'] ~= true then return {0, 0, -2} end
local userRaw = redis.call('GET', KEYS[1])
if not userRaw then return {0, 0, -1} end
local user = cjson.decode(userRaw)
local uname = user['username']
if type(uname) ~= 'string' then uname = '' end
local email = user['email']
if type(email) ~= 'string' then email = '' end
if uname ~= ARGV[5] or email ~= ARGV[6] then return {0, 0, -4} end
if user['role'] == 'superadmin' and user['isActive'] == true then
  if countOtherSupers(8 + n, id) == 0 then return {0, 0, -3} end
end
local moved = 0
for i = 1, n do
  local rid = ARGV[6 + i]
  local refKey = KEYS[7 + i]
  local score = redis.call('ZSCORE', KEYS[2], rid)
  if score then
    local raw = redis.call('GET', refKey)
    if raw then
      local rec = cjson.decode(raw)
      if rec['ownerId'] == id then
        rec['ownerId'] = tid
        rec['updatedAt'] = ARGV[3]
        redis.call('SET', refKey, cjson.encode(rec))
        redis.call('ZADD', KEYS[3], score, rid)
        moved = moved + 1
      end
    end
    redis.call('ZREM', KEYS[2], rid)
  end
end
if redis.call('ZCARD', KEYS[2]) > 0 then return {moved, 0, 1} end
if ARGV[5] ~= '' and redis.call('GET', KEYS[6]) == id then redis.call('DEL', KEYS[6]) end
if ARGV[6] ~= '' and redis.call('GET', KEYS[7]) == id then redis.call('DEL', KEYS[7]) end
redis.call('DEL', KEYS[1])
redis.call('DEL', KEYS[2])
redis.call('SREM', KEYS[5], id)
return {moved, 1, 1}
`;

export type DeleteBatchResult = {
  moved: number;
  done: boolean;
  status: "ok" | "USER_MISSING" | "TARGET_INVALID" | "LAST_SUPERADMIN" | "IDENTITY_CHANGED";
};

/**
 * Runs ONE batch of deleteUser (see DELETE_USER_BATCH_LUA). `guardUserIds` should be the ids of
 * all users (fresh read); the deleted user itself is excluded automatically.
 */
export async function deleteUserBatchAtomic(
  id: string,
  targetId: string,
  nowIso: string,
  guardUserIds: string[] = [],
  batchSize = 300,
): Promise<DeleteBatchResult> {
  const redis = getRedis();
  const user = await getUserById(id);
  if (!user) return { moved: 0, done: false, status: "USER_MISSING" };
  const rids = (await redis.zrange<string[]>(rk(`refs:owner:${id}`), 0, batchSize - 1)).map(String);
  const uname = user.username ?? "";
  const email = user.email ?? "";
  const guardKeys = guardUserIds.filter((uid) => uid !== id).map((uid) => userKey(uid));
  const res = (await redis.eval(
    DELETE_USER_BATCH_LUA,
    [
      userKey(id),
      rk(`refs:owner:${id}`),
      rk(`refs:owner:${targetId}`),
      userKey(targetId),
      rk("users"),
      uname ? usernameKey(uname) : NO_KEY(),
      email ? emailKey(email) : NO_KEY(),
      ...rids.map((rid) => rk(`ref:${rid}`)),
      ...guardKeys,
    ],
    [id, targetId, nowIso, String(rids.length), uname, email, ...rids],
  )) as unknown[];
  const [moved, done, status] = res.map((v) => Number(v));
  return {
    moved: moved ?? 0,
    done: done === 1,
    status:
      status === -1
        ? "USER_MISSING"
        : status === -2
          ? "TARGET_INVALID"
          : status === -3
            ? "LAST_SUPERADMIN"
            : status === -4
              ? "IDENTITY_CHANGED"
              : "ok",
  };
}

/**
 * Atomically inserts a referral ONLY if (userIdNormalized, referralNormalized) does not exist
 * and the owner account still exists. Soft-deleted rows keep their pair key, so they remain reserved.
 */
const INSERT_REFERRAL_LUA = `
if redis.call('EXISTS', KEYS[5]) == 0 then
  return -1
end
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
      userKey(rec.ownerId),
    ],
    [rec.id, JSON.stringify(rec), String(scoreMs)],
  );
  // The owner account was deleted mid-request: never create an orphaned referral.
  if (Number(res) === -1) throw new AppError("FORBIDDEN");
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
 * The target owner must still exist and be active at commit time.
 */
const TRANSFER_REFERRAL_LUA = `
local curRaw = redis.call('GET', KEYS[1])
if not curRaw then return 0 end
local cur = cjson.decode(curRaw)
if cur['ownerId'] ~= ARGV[4] or cur['updatedAt'] ~= ARGV[5] then return 0 end
local targetRaw = redis.call('GET', KEYS[4])
if not targetRaw then return -1 end
if cjson.decode(targetRaw)['isActive'] ~= true then return -1 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZREM', KEYS[2], ARGV[1])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]), ARGV[1])
return 1
`;

export async function transferReferralAtomic(oldRec: ReferralRecord, updated: ReferralRecord): Promise<boolean> {
  const scoreMs = Date.parse(updated.createdAt);
  const res = await getRedis().eval(
    TRANSFER_REFERRAL_LUA,
    [rk(`ref:${updated.id}`), rk(`refs:owner:${oldRec.ownerId}`), rk(`refs:owner:${updated.ownerId}`), userKey(updated.ownerId)],
    [updated.id, JSON.stringify(updated), String(scoreMs), oldRec.ownerId, oldRec.updatedAt],
  );
  // Target owner was deleted or deactivated concurrently.
  if (Number(res) === -1) throw new AppError("INVALID_INPUT", "OWNER_INVALID");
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

const RENEW_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
return 0
`;

/** Extends a lock we still hold. Returns false if the lock expired or was taken over. */
export async function renewLock(lockKey: string, lockToken: string, ttlSeconds: number): Promise<boolean> {
  return Number(await getRedis().eval(RENEW_LOCK_LUA, [lockKey], [lockToken, String(ttlSeconds)])) === 1;
}

/* ------------------------------------------------------------------ */
/* Password reset tokens (single use, indexed per user so they can be revoked) */
/* ------------------------------------------------------------------ */

export const resetKey = (tokenHash: string) => rk(`reset:${tokenHash}`);
export const userResetsKey = (userId: string) => rk(`user_resets:${userId}`);

export interface ResetTokenRecord {
  userId: string;
  email: string | null;
  issuedAt?: string;
}

/**
 * Stores a reset token only if the user exists and is active, and indexes it under the user.
 * KEYS: reset:<hash>, user_resets:<uid>, user:<uid>   ARGV: json, ttlSeconds, hash
 */
const ISSUE_RESET_LUA = `
local raw = redis.call('GET', KEYS[3])
if not raw then return 0 end
if cjson.decode(raw)['isActive'] ~= true then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2]))
return 1
`;

export async function issueResetAtomic(tokenHash: string, rec: ResetTokenRecord, ttlSeconds: number): Promise<boolean> {
  const res = await getRedis().eval(
    ISSUE_RESET_LUA,
    [resetKey(tokenHash), userResetsKey(rec.userId), userKey(rec.userId)],
    [JSON.stringify(rec), String(ttlSeconds), tokenHash],
  );
  return Number(res) === 1;
}

/**
 * Consumes (deletes) a reset token. Valid only if it is still indexed under its user (not
 * revoked by a password change / deactivation / deletion) and the user exists and is active.
 * KEYS: reset:<hash>, user_resets:<uid>, user:<uid>   ARGV: hash, uid
 */
const CONSUME_RESET_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local rec = cjson.decode(raw)
if rec['userId'] ~= ARGV[2] then return 0 end
redis.call('DEL', KEYS[1])
local indexed = redis.call('SREM', KEYS[2], ARGV[1])
if indexed ~= 1 then return 0 end
local userRaw = redis.call('GET', KEYS[3])
if not userRaw then return 0 end
if cjson.decode(userRaw)['isActive'] ~= true then return 0 end
return 1
`;

export async function consumeResetAtomic(tokenHash: string): Promise<ResetTokenRecord | null> {
  const redis = getRedis();
  const rec = parseJson<ResetTokenRecord>(await redis.get(resetKey(tokenHash)));
  if (!rec?.userId || typeof rec.userId !== "string") return null;
  const res = await redis.eval(
    CONSUME_RESET_LUA,
    [resetKey(tokenHash), userResetsKey(rec.userId), userKey(rec.userId)],
    [tokenHash, rec.userId],
  );
  return Number(res) === 1 ? rec : null;
}

/**
 * Invalidates every outstanding reset link of a user (password set/changed, deactivated, deleted).
 * KEYS: user_resets:<uid>, reset:<hash>...   ARGV: hash...
 */
const REVOKE_RESETS_LUA = `
for i = 2, #KEYS do
  redis.call('DEL', KEYS[i])
  redis.call('SREM', KEYS[1], ARGV[i - 1])
end
if redis.call('SCARD', KEYS[1]) == 0 then redis.call('DEL', KEYS[1]) end
return #KEYS - 1
`;

export async function revokeUserResetTokens(userId: string): Promise<void> {
  const redis = getRedis();
  const hashes = (await redis.smembers<string[]>(userResetsKey(userId))).map(String);
  await redis.eval(REVOKE_RESETS_LUA, [userResetsKey(userId), ...hashes.map(resetKey)], hashes);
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
