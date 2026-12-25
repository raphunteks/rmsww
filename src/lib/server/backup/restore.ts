import "server-only";
import { getRedis, rk } from "@/lib/redis/client";
import { emailKey, pairKey, userKey, usernameKey, writeAudit } from "@/lib/redis/store";
import { revokeUserSessions, type Access } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import type { Snapshot } from "./format";

export type RestoreMode = "merge" | "replace";

export interface RestoreCount {
  /** Records written by this restore. */
  added: number;
  /** Records that already existed (same id): left untouched. */
  existing: number;
  /** Records refused because they clash with other data (taken UserID/email, taken pair, missing owner). */
  conflicts: number;
}

export interface RestoreSummary {
  mode: RestoreMode;
  backupCreatedAt: string;
  users: RestoreCount;
  referrals: RestoreCount;
  attempts: RestoreCount;
  audit: RestoreCount;
  settings: RestoreCount;
}

const NO_KEY = () => rk("__none__");
const empty = (): RestoreCount => ({ added: 0, existing: 0, conflicts: 0 });

/** KEYS: user, usernameKey|NO_KEY, emailKey|NO_KEY, users set. ARGV: id, json, hasUsername, hasEmail. */
const RESTORE_USER_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
if ARGV[3] == '1' and redis.call('EXISTS', KEYS[2]) == 1 then return -1 end
if ARGV[4] == '1' and redis.call('EXISTS', KEYS[3]) == 1 then return -1 end
if ARGV[3] == '1' then redis.call('SET', KEYS[2], ARGV[1]) end
if ARGV[4] == '1' then redis.call('SET', KEYS[3], ARGV[1]) end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SADD', KEYS[4], ARGV[1])
return 1
`;

/**
 * KEYS: ref, pair, refs:all, refs:owner:<owner>, user:<owner>. ARGV: id, json, scoreMs.
 * Never writes over an existing referral and never takes a pair that is already reserved
 * (soft-deleted rows keep their pair too), so the UserID+Referral uniqueness rule holds.
 */
const RESTORE_REFERRAL_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
if redis.call('EXISTS', KEYS[5]) == 0 then return -1 end
if redis.call('EXISTS', KEYS[2]) == 1 then return -1 end
redis.call('SET', KEYS[2], ARGV[1])
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]), ARGV[1])
redis.call('ZADD', KEYS[4], tonumber(ARGV[3]), ARGV[1])
return 1
`;

/** KEYS: attempt, attempts:all, attempts:staff:<staff>. ARGV: id, json, scoreMs. */
const RESTORE_ATTEMPT_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZADD', KEYS[2], tonumber(ARGV[3]), ARGV[1])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]), ARGV[1])
return 1
`;

/**
 * KEYS: audit:<id>, audit:ids, audit:seq. ARGV: id, json.
 * Append-only: an id that already exists is never replaced, and the sequence only moves
 * forward so new log entries can never reuse a restored id.
 */
const RESTORE_AUDIT_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZADD', KEYS[2], tonumber(ARGV[1]), ARGV[1])
local seq = tonumber(redis.call('GET', KEYS[3]) or '0')
if seq < tonumber(ARGV[1]) then redis.call('SET', KEYS[3], ARGV[1]) end
return 1
`;

type Op = { script: string; keys: string[]; args: string[] };

/** Runs many small scripts in pipelined chunks and returns their integer results in order. */
async function runOps(ops: Op[], chunk = 100): Promise<number[]> {
  const out: number[] = [];
  const redis = getRedis();
  for (let i = 0; i < ops.length; i += chunk) {
    const pipe = redis.pipeline();
    for (const op of ops.slice(i, i + chunk)) pipe.eval(op.script, op.keys, op.args);
    const res = await pipe.exec();
    for (const r of res) out.push(Number(r));
  }
  return out;
}

function tally(results: number[]): RestoreCount {
  const c = empty();
  for (const r of results) {
    if (r === 1) c.added++;
    else if (r === 0) c.existing++;
    else c.conflicts++;
  }
  return c;
}

function scoreOf(iso: string): string {
  const ms = Date.parse(iso);
  return String(Number.isFinite(ms) ? ms : 0);
}

function escapeGlob(s: string): string {
  return s.replace(/[*?[\]\\]/g, "\\$&");
}

async function scanDelete(pattern: string): Promise<number> {
  const redis = getRedis();
  let cursor = "0";
  let deleted = 0;
  do {
    const [next, keys] = await redis.scan(cursor, { match: pattern, count: 500 });
    cursor = String(next);
    for (let i = 0; i < keys.length; i += 200) {
      const slice = keys.slice(i, i + 200);
      if (slice.length) deleted += Number(await redis.del(...slice));
    }
  } while (cursor !== "0");
  return deleted;
}

/** Removes users, member data, submission attempts and settings. The audit log is never removed. */
async function wipeData(): Promise<void> {
  const redis = getRedis();
  const p = escapeGlob(rk(""));
  for (const pattern of ["user:*", "user_username:*", "user_email:*", "ref:*", "pair:*", "refs:owner:*", "attempt:*", "attempts:staff:*"]) {
    await scanDelete(`${p}${pattern}`);
  }
  await redis.del(rk("users"), rk("refs:all"), rk("attempts:all"), rk("settings"));
}

/**
 * Restores a snapshot.
 *
 * merge (default): adds what is missing and leaves every existing record exactly as it is.
 * replace: clears users, member data, attempts and settings first, then loads the backup.
 *   Requires the acting Superadmin to be an active Superadmin inside the backup, so the
 *   restore can never lock its own operator out. The audit log is merged in both modes.
 */
export async function restoreSnapshot(actor: Access, snap: Snapshot, mode: RestoreMode): Promise<RestoreSummary> {
  if (actor.role !== "superadmin" || !actor.isActive) throw new AppError("FORBIDDEN");
  const redis = getRedis();
  const lockKey = rk("backup:restore_lock");
  const locked = await redis.set(lockKey, actor.userId, { nx: true, ex: 300 });
  if (!locked) throw new AppError("CONFLICT", "RESTORE_IN_PROGRESS");
  try {
    let revokeIds: string[] = [];
    if (mode === "replace") {
      const self = snap.users.find((u) => u.id === actor.userId);
      if (!self || self.role !== "superadmin" || !self.isActive) throw new AppError("INVALID_INPUT", "RESTORE_ACTOR_MISSING");
      const current = await redis.smembers<string[]>(rk("users"));
      const keep = new Set(snap.users.map((u) => u.id));
      revokeIds = current.map(String).filter((id) => !keep.has(id));
      await wipeData();
    }

    const userOps: Op[] = snap.users.map((u) => {
      const username = u.username ? u.username.trim().toLowerCase() : null;
      const email = u.email ? u.email.trim().toLowerCase() : null;
      return {
        script: RESTORE_USER_LUA,
        keys: [userKey(u.id), username ? usernameKey(username) : NO_KEY(), email ? emailKey(email) : NO_KEY(), rk("users")],
        args: [u.id, JSON.stringify({ ...u, username, email }), username ? "1" : "0", email ? "1" : "0"],
      };
    });
    const users = tally(await runOps(userOps));

    // Users first, so referrals of restored owners find their owner account.
    const refOps: Op[] = snap.referrals.map((r) => ({
      script: RESTORE_REFERRAL_LUA,
      keys: [rk(`ref:${r.id}`), pairKey(r.userIdNormalized, r.referralNormalized), rk("refs:all"), rk(`refs:owner:${r.ownerId}`), userKey(r.ownerId)],
      args: [r.id, JSON.stringify(r), scoreOf(r.createdAt)],
    }));
    const referrals = tally(await runOps(refOps));

    const attemptOps: Op[] = snap.attempts.map((a) => ({
      script: RESTORE_ATTEMPT_LUA,
      keys: [rk(`attempt:${a.id}`), rk("attempts:all"), rk(`attempts:staff:${a.staffId}`)],
      args: [a.id, JSON.stringify(a), scoreOf(a.createdAt)],
    }));
    const attempts = tally(await runOps(attemptOps));

    const auditOps: Op[] = snap.audit.map((a) => ({
      script: RESTORE_AUDIT_LUA,
      keys: [rk(`audit:${a.id}`), rk("audit:ids"), rk("audit:seq")],
      args: [String(a.id), JSON.stringify(a)],
    }));
    const audit = tally(await runOps(auditOps));

    const settings = empty();
    const entries = Object.entries(snap.settings);
    if (entries.length) {
      const pipe = redis.pipeline();
      for (const [k, v] of entries) pipe.hsetnx(rk("settings"), k, v);
      for (const r of await pipe.exec()) {
        if (Number(r) === 1) settings.added++;
        else settings.existing++;
      }
    }

    for (const id of revokeIds) await revokeUserSessions(id);

    const summary: RestoreSummary = { mode, backupCreatedAt: snap.createdAt, users, referrals, attempts, audit, settings };
    await writeAudit({
      actorId: actor.userId,
      action: mode === "replace" ? "backup.restore_replace" : "backup.restore_merge",
      entityType: "backup",
      entityId: null,
      metadata: JSON.parse(JSON.stringify(summary)),
    });
    return summary;
  } finally {
    await redis.del(lockKey);
  }
}
