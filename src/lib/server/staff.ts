import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { getRedis, rk } from "@/lib/redis/client";
import {
  consumeResetAtomic,
  createUserAtomic,
  deleteUserBatchAtomic,
  getAllUsers,
  getUserByEmail,
  getUserById,
  issueResetAtomic,
  releaseLock,
  renewLock,
  revokeUserResetTokens,
  saveUser,
  updateUserIdentityAtomic,
  writeAudit,
  type UserRecord,
} from "@/lib/redis/store";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { revokeUserSessions, type Access } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";
import { optionalEmailSchema, usernameSchema } from "@/lib/validation/staff";

export { DELETED_ACCOUNT_LABEL } from "@/lib/redis/store";
export { normalizeUsername, usernameError, usernameSchema, USERNAME_RE } from "@/lib/validation/staff";

export const passwordSchema = z
  .string()
  .min(10)
  .max(72)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v));

const fullNameSchema = z.string().trim().min(1).max(120);

export const createStaffSchema = z.object({
  fullName: fullNameSchema,
  username: usernameSchema,
  email: optionalEmailSchema,
  password: passwordSchema,
});

export const updateStaffSchema = z.object({
  fullName: fullNameSchema,
  username: usernameSchema,
  email: optionalEmailSchema,
  role: z.enum(["superadmin", "staff"]),
  isActive: z.boolean(),
});

export const setStaffActiveSchema = z.object({ isActive: z.boolean() });

export const deleteStaffSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100),
  transferTo: z.uuid(),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type DeleteStaffInput = z.infer<typeof deleteStaffSchema>;

/** Maps a zod validation failure of staff input to a field-level AppError. */
export function staffInputError(error: z.ZodError): AppError {
  const field = error.issues[0]?.path[0];
  const detail: Record<string, string> = {
    password: "PASSWORD_WEAK",
    username: "USERNAME_INVALID",
    email: "EMAIL_INVALID",
    fullName: "FULL_NAME_INVALID",
    ids: "IDS_INVALID",
    transferTo: "TRANSFER_TARGET_INVALID",
  };
  return new AppError("INVALID_INPUT", typeof field === "string" ? detail[field] : undefined);
}

export interface StaffRow {
  id: string;
  username: string | null;
  email: string | null;
  fullName: string;
  role: "superadmin" | "staff";
  isActive: boolean;
  createdAt: string;
}

const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
const RESET_TTL_SECONDS = 15 * 60;
const STAFF_LOCK_TTL_SECONDS = 120;
const STAFF_LOCK_WAIT_MS = 10_000;
/** Bounded retries when the delete script reports the user's identity changed between read and write. */
const MAX_IDENTITY_RETRIES = 5;

async function requireAdmin(access: Access): Promise<UserRecord> {
  const actor = await getUserById(access.userId);
  if (!actor) throw new AppError("FORBIDDEN");
  if (!actor.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (actor.role !== "superadmin") throw new AppError("FORBIDDEN");
  return actor;
}

function toRow(u: UserRecord): StaffRow {
  return {
    id: u.id,
    username: u.username ?? null,
    email: u.email ?? null,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
}

function identitySnapshot(u: UserRecord) {
  return { fullName: u.fullName, username: u.username ?? null, email: u.email ?? null, role: u.role, isActive: u.isActive };
}

export async function listStaff(access: Access): Promise<StaffRow[]> {
  await requireAdmin(access);
  const users = await getAllUsers();
  return users
    .map(toRow)
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.fullName.localeCompare(b.fullName));
}

export async function getStaff(access: Access, id: string): Promise<StaffRow | null> {
  await requireAdmin(access);
  const user = await getUserById(id);
  return user ? toRow(user) : null;
}

export async function createStaff(access: Access, input: CreateStaffInput): Promise<string> {
  const actor = await requireAdmin(access);
  if (CONTROL_RE.test(input.fullName)) throw new AppError("INVALID_INPUT", "FULL_NAME_INVALID");
  const username = usernameSchema.parse(input.username);
  const email = input.email ?? null;

  await writeAudit({
    actorId: actor.id,
    action: "staff.create_requested",
    entityType: "profile",
    entityId: null,
    metadata: { username, emailDomain: email ? (email.split("@")[1] ?? "") : null },
  });

  const now = new Date().toISOString();
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const user: UserRecord = {
    id,
    username,
    email,
    fullName: input.fullName.trim(),
    role: "staff",
    isActive: true,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  const created = await createUserAtomic(user);
  if (created !== "ok") {
    await writeAudit({
      actorId: actor.id,
      action: "staff.create_failed",
      entityType: "profile",
      entityId: null,
      metadata: { reason: created },
    });
    throw new AppError("CONFLICT", created);
  }

  await writeAudit({
    actorId: actor.id,
    action: "staff.created",
    entityType: "profile",
    entityId: id,
    newValues: identitySnapshot(user),
  });

  return id;
}

/**
 * Serializes every staff mutation that can change who is an active superadmin or who exists
 * (update, activate/deactivate, set password, delete) on ONE lock. Callers must re-check their
 * preconditions (actor still an active superadmin, remaining superadmins) from FRESH reads after
 * the lock is acquired; the final Lua writes re-verify the superadmin count as defense in depth.
 */
async function withStaffLock<T>(fn: (renew: () => Promise<void>) => Promise<T>): Promise<T> {
  const redis = getRedis();
  const lockKey = rk("lock:staff_delete");
  const lockToken = randomUUID();
  const deadline = Date.now() + STAFF_LOCK_WAIT_MS;
  let acquired = false;
  for (;;) {
    acquired = (await redis.set(lockKey, lockToken, { nx: true, ex: STAFF_LOCK_TTL_SECONDS })) === "OK";
    if (acquired || Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!acquired) throw new AppError("CONFLICT", "STAFF_CHANGED");
  const renew = async () => {
    // A long delete must never outlive its lock: extend it, and stop if it was lost.
    if (!(await renewLock(lockKey, lockToken, STAFF_LOCK_TTL_SECONDS))) throw new AppError("CONFLICT", "STAFF_CHANGED");
  };
  try {
    return await fn(renew);
  } finally {
    await releaseLock(lockKey, lockToken);
  }
}

/** Throws LAST_SUPERADMIN when removing `id` from the active superadmins would leave none. */
function assertAnotherSuperadmin(users: UserRecord[], removedIds: string[], detailCode: "INVALID_INPUT" | "FORBIDDEN") {
  const remaining = users.filter((u) => u.role === "superadmin" && u.isActive && !removedIds.includes(u.id)).length;
  if (remaining === 0) throw new AppError(detailCode, "LAST_SUPERADMIN");
}

/**
 * Applies an identity/role/status change under the staff lock. `build` receives the FRESH
 * record and returns the new one. Must be called inside withStaffLock.
 */
async function applyStaffChange(
  access: Access,
  id: string,
  build: (old: UserRecord) => UserRecord | null,
): Promise<{ actor: UserRecord; old: UserRecord; updated: UserRecord } | null> {
  // Fresh read after the lock: the actor may have been demoted/deactivated/deleted while we waited.
  const actor = await requireAdmin(access);
  const old = await getUserById(id);
  if (!old) throw new AppError("NOT_FOUND");
  const next = build(old);
  if (!next) return null;
  const updated: UserRecord = { ...next, updatedAt: new Date().toISOString() };

  if (id === actor.id && (updated.role !== old.role || updated.isActive !== old.isActive)) {
    throw new AppError("FORBIDDEN", "SELF_ROLE_OR_STATUS_CHANGE");
  }

  const removesSuper = old.role === "superadmin" && old.isActive && (updated.role !== "superadmin" || !updated.isActive);
  let guardIds: string[] | undefined;
  if (removesSuper) {
    const users = await getAllUsers();
    assertAnotherSuperadmin(users, [id], "INVALID_INPUT");
    guardIds = users.map((u) => u.id);
  }

  const res = await updateUserIdentityAtomic(old, updated, guardIds);
  if (res === "USERNAME_TAKEN" || res === "EMAIL_TAKEN") throw new AppError("CONFLICT", res);
  if (res === "NOT_FOUND") throw new AppError("NOT_FOUND");
  if (res === "LAST_SUPERADMIN") throw new AppError("INVALID_INPUT", "LAST_SUPERADMIN");
  if (res !== "ok") throw new AppError("CONFLICT", "STAFF_CHANGED");

  // Immediately revoke all sessions and outstanding reset links when deactivated.
  if (old.isActive && !updated.isActive) {
    await revokeUserSessions(id);
    await revokeUserResetTokens(id);
  }

  const action =
    old.isActive && !updated.isActive
      ? "staff.deactivated"
      : !old.isActive && updated.isActive
        ? "staff.reactivated"
        : "staff.updated";

  await writeAudit({
    actorId: actor.id,
    action,
    entityType: "profile",
    entityId: id,
    oldValues: identitySnapshot(old),
    newValues: identitySnapshot(updated),
  });
  return { actor, old, updated };
}

export async function updateStaff(access: Access, id: string, input: UpdateStaffInput): Promise<void> {
  await requireAdmin(access);
  const name = input.fullName.trim();
  if (!name || name.length > 120 || CONTROL_RE.test(name)) {
    throw new AppError("INVALID_INPUT", "FULL_NAME_INVALID");
  }
  const username = usernameSchema.parse(input.username);
  const email = input.email ?? null;

  await withStaffLock(() =>
    applyStaffChange(access, id, (old) => ({
      ...old,
      username,
      email,
      fullName: name,
      role: input.role,
      isActive: input.isActive,
    })),
  );
}

/**
 * Changes ONLY the active flag (quick Aktifkan/Nonaktifkan), leaving every other field as it is
 * in Redis at write time, so a stale client row can never overwrite newer edits.
 */
export async function setStaffActive(access: Access, id: string, isActive: boolean): Promise<void> {
  await requireAdmin(access);
  await withStaffLock(() => applyStaffChange(access, id, (old) => (old.isActive === isActive ? null : { ...old, isActive })));
}

/** Superadmin sets a new password directly; all of that user's sessions and reset links are revoked. */
export async function setStaffPassword(access: Access, id: string, password: string): Promise<void> {
  await requireAdmin(access);
  if (!passwordSchema.safeParse(password).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
  const passwordHash = await hashPassword(password);
  await withStaffLock(async () => {
    const actor = await requireAdmin(access);
    const user = await getUserById(id);
    if (!user) throw new AppError("NOT_FOUND");
    const saved = await saveUser({ ...user, passwordHash, updatedAt: new Date().toISOString() });
    if (!saved) throw new AppError("NOT_FOUND");
    await revokeUserSessions(id);
    await revokeUserResetTokens(id);
    await writeAudit({
      actorId: actor.id,
      action: "staff.password_set",
      entityType: "profile",
      entityId: id,
    });
  });
}

/**
 * Permanently deletes staff accounts after moving ownership of ALL their referrals
 * (active and soft-deleted) to `transferTo`. createdBy/createdByName never change,
 * pair keys are untouched (soft-deleted pairs stay reserved), attempts/audit are kept.
 * Ids that no longer exist (deleted elsewhere) are treated as already deleted and skipped.
 */
export async function deleteStaff(access: Access, input: DeleteStaffInput): Promise<{ deleted: number; transferred: number }> {
  const precheck = await requireAdmin(access);
  const parsed = deleteStaffSchema.safeParse(input);
  if (!parsed.success) throw staffInputError(parsed.error);
  const ids = [...new Set(parsed.data.ids.map((v) => v.toLowerCase()))];
  const transferTo = parsed.data.transferTo.toLowerCase();
  if (ids.length !== parsed.data.ids.length) throw new AppError("INVALID_INPUT", "IDS_INVALID");
  if (ids.includes(precheck.id)) throw new AppError("FORBIDDEN", "SELF_DELETE");
  if (ids.includes(transferTo)) throw new AppError("INVALID_INPUT", "TRANSFER_TARGET_INVALID");

  // Serialized with every other staff mutation so concurrent requests cannot jointly remove the
  // last superadmin, act with a revoked actor, or delete each other's transfer target.
  return withStaffLock(async (renew) => {
    // Re-check the actor from a FRESH read: they may have been deleted/demoted while waiting.
    const actor = await requireAdmin(access);
    const users = await getAllUsers();
    const byId = new Map(users.map((u) => [u.id, u]));
    // Already-gone ids are skipped (idempotent bulk delete), not a failure of the whole batch.
    const targets = ids.map((id) => byId.get(id)).filter((u): u is UserRecord => Boolean(u));
    const target = byId.get(transferTo);
    if (!target || !target.isActive) throw new AppError("INVALID_INPUT", "TRANSFER_TARGET_INVALID");
    assertAnotherSuperadmin(users, ids, "FORBIDDEN");
    const guardIds = users.map((u) => u.id);

    let deleted = 0;
    let transferred = 0;
    for (const user of targets) {
      // Cut off access first; the record itself is removed atomically with the last ownership move.
      await revokeUserSessions(user.id);
      let moved = 0;
      let done = false;
      let identityRetries = 0;
      for (;;) {
        await renew();
        const res = await deleteUserBatchAtomic(user.id, transferTo, new Date().toISOString(), guardIds);
        moved += res.moved;
        if (res.status === "TARGET_INVALID") throw new AppError("INVALID_INPUT", "TRANSFER_TARGET_INVALID");
        if (res.status === "LAST_SUPERADMIN") throw new AppError("FORBIDDEN", "LAST_SUPERADMIN");
        if (res.status === "IDENTITY_CHANGED") {
          if (++identityRetries > MAX_IDENTITY_RETRIES) throw new AppError("CONFLICT", "STAFF_CHANGED");
          continue;
        }
        if (res.status === "USER_MISSING") break;
        if (res.done) {
          done = true;
          break;
        }
      }
      // Sweep sessions and reset links that may have been created while ownership was moving.
      await revokeUserSessions(user.id);
      await revokeUserResetTokens(user.id);
      transferred += moved;
      if (!done && moved === 0) continue; // vanished concurrently: nothing to record
      if (done) deleted += 1;
      await writeAudit({
        actorId: actor.id,
        action: "staff.deleted",
        entityType: "user",
        entityId: user.id,
        oldValues: { fullName: user.fullName, username: user.username ?? null, email: user.email ?? null, role: user.role },
        metadata: { transferTo, transferred: moved },
      });
    }
    return { deleted, transferred };
  });
}

export async function updateOwnProfile(access: Access, fullName: string): Promise<void> {
  const user = await getUserById(access.userId);
  if (!user || !user.isActive) throw new AppError("ACCOUNT_INACTIVE");
  const name = fullName.trim();
  if (!name || name.length > 120 || CONTROL_RE.test(name)) {
    throw new AppError("INVALID_INPUT", "FULL_NAME_INVALID");
  }
  const oldName = user.fullName;
  await saveUser({ ...user, fullName: name, updatedAt: new Date().toISOString() });
  await writeAudit({
    actorId: user.id,
    action: "profile.self_updated",
    entityType: "profile",
    entityId: user.id,
    oldValues: { fullName: oldName },
    newValues: { fullName: name },
  });
}

export async function changeOwnPassword(access: Access, currentPassword: string, newPassword: string): Promise<void> {
  const user = await getUserById(access.userId);
  if (!user || !user.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (!passwordSchema.safeParse(newPassword).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) throw new AppError("FORBIDDEN");
  const passwordHash = await hashPassword(newPassword);
  await saveUser({ ...user, passwordHash, updatedAt: new Date().toISOString() });
  await revokeUserSessions(user.id);
  await revokeUserResetTokens(user.id);
}

export async function setUserPassword(userId: string, newPassword: string): Promise<UserRecord> {
  const user = await getUserById(userId);
  if (!user) throw new AppError("NOT_FOUND");
  if (!passwordSchema.safeParse(newPassword).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
  const passwordHash = await hashPassword(newPassword);
  const updated = { ...user, passwordHash, updatedAt: new Date().toISOString() };
  if (!(await saveUser(updated))) throw new AppError("NOT_FOUND");
  await revokeUserSessions(userId);
  await revokeUserResetTokens(userId);
  return updated;
}

async function issueResetToken(user: UserRecord): Promise<{ token: string; url: string; userId: string } | null> {
  if (!user.isActive) return null;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  // Atomic: stored only if the account still exists and is active; indexed per user so a later
  // password change, deactivation or deletion revokes it.
  const ok = await issueResetAtomic(
    tokenHash,
    { userId: user.id, email: user.email ?? null, issuedAt: new Date().toISOString() },
    RESET_TTL_SECONDS,
  );
  if (!ok) return null;
  const url = `${env.appUrl}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=recovery`;
  return { token, url, userId: user.id };
}

/** Issues a single-use password reset token stored in Redis (15 min TTL). Self-service: email only. */
export async function issueResetTokenForEmail(email: string): Promise<{ token: string; url: string; userId: string } | null> {
  const user = await getUserByEmail(email);
  if (!user) return null;
  return issueResetToken(user);
}

/**
 * Single use. Refused when the link was revoked (password set/changed, account deactivated or
 * deleted after it was issued) or the account is no longer active.
 */
export async function consumeResetToken(token: string): Promise<{ userId: string; email: string | null } | null> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const rec = await consumeResetAtomic(tokenHash);
  return rec ? { userId: rec.userId, email: rec.email ?? null } : null;
}

export async function sendPasswordReset(access: Access, id: string): Promise<{ resetUrl: string }> {
  const actor = await requireAdmin(access);
  const staff = await getUserById(id);
  if (!staff) throw new AppError("NOT_FOUND");
  await writeAudit({
    actorId: actor.id,
    action: "staff.password_reset_requested",
    entityType: "profile",
    entityId: id,
  });
  const issued = await issueResetToken(staff);
  if (!issued) {
    await writeAudit({
      actorId: actor.id,
      action: "staff.password_reset_failed",
      entityType: "profile",
      entityId: id,
    });
    throw new AppError("INVALID_INPUT", "ACCOUNT_INACTIVE");
  }
  await writeAudit({
    actorId: actor.id,
    action: "staff.password_reset_sent",
    entityType: "profile",
    entityId: id,
  });
  return { resetUrl: issued.url };
}
