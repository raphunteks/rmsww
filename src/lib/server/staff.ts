import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { getRedis, rk } from "@/lib/redis/client";
import {
  createUserAtomic,
  getAllUsers,
  getUserByEmail,
  getUserById,
  parseJson,
  saveUser,
  writeAudit,
  type UserRecord,
} from "@/lib/redis/store";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { revokeUserSessions, type Access } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";

export const passwordSchema = z
  .string()
  .min(10)
  .max(72)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v));

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  password: passwordSchema,
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(["superadmin", "staff"]),
  isActive: z.boolean(),
});

export interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  role: "superadmin" | "staff";
  isActive: boolean;
  createdAt: string;
}

const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
const RESET_TTL_SECONDS = 15 * 60;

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
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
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

export async function createStaff(access: Access, input: z.infer<typeof createStaffSchema>): Promise<string> {
  const actor = await requireAdmin(access);
  if (CONTROL_RE.test(input.fullName)) throw new AppError("INVALID_INPUT", "FULL_NAME_INVALID");

  await writeAudit({
    actorId: actor.id,
    action: "staff.create_requested",
    entityType: "profile",
    entityId: null,
    metadata: { emailDomain: input.email.split("@")[1] ?? "" },
  });

  const now = new Date().toISOString();
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const user: UserRecord = {
    id,
    email: input.email.toLowerCase(),
    fullName: input.fullName.trim(),
    role: "staff",
    isActive: true,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  const created = await createUserAtomic(user);
  if (!created) {
    await writeAudit({
      actorId: actor.id,
      action: "staff.create_failed",
      entityType: "profile",
      entityId: null,
      metadata: { reason: "EMAIL_TAKEN" },
    });
    throw new AppError("INVALID_INPUT", "EMAIL_TAKEN");
  }

  await writeAudit({
    actorId: actor.id,
    action: "staff.created",
    entityType: "profile",
    entityId: id,
    newValues: { fullName: user.fullName, role: user.role, isActive: user.isActive },
  });

  return id;
}

export async function updateStaff(access: Access, id: string, input: z.infer<typeof updateStaffSchema>): Promise<void> {
  const actor = await requireAdmin(access);
  const name = input.fullName.trim();
  if (!name || name.length > 120 || CONTROL_RE.test(name)) {
    throw new AppError("INVALID_INPUT", "FULL_NAME_INVALID");
  }

  const old = await getUserById(id);
  if (!old) throw new AppError("NOT_FOUND");

  if (id === actor.id && (input.role !== old.role || !input.isActive)) {
    throw new AppError("FORBIDDEN", "SELF_ROLE_OR_STATUS_CHANGE");
  }

  if (old.role === "superadmin" && old.isActive && (input.role !== "superadmin" || !input.isActive)) {
    const users = await getAllUsers();
    const remaining = users.filter((u) => u.role === "superadmin" && u.isActive && u.id !== id).length;
    if (remaining === 0) {
      throw new AppError("INVALID_INPUT", "LAST_SUPERADMIN");
    }
  }

  const updated: UserRecord = {
    ...old,
    fullName: name,
    role: input.role,
    isActive: input.isActive,
    updatedAt: new Date().toISOString(),
  };
  await saveUser(updated);

  // Immediately revoke all sessions when deactivated.
  if (old.isActive && !input.isActive) {
    await revokeUserSessions(id);
  }

  const action =
    old.isActive && !input.isActive
      ? "staff.deactivated"
      : !old.isActive && input.isActive
        ? "staff.reactivated"
        : "staff.updated";

  await writeAudit({
    actorId: actor.id,
    action,
    entityType: "profile",
    entityId: id,
    oldValues: { fullName: old.fullName, role: old.role, isActive: old.isActive },
    newValues: { fullName: updated.fullName, role: updated.role, isActive: updated.isActive },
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
}

export async function setUserPassword(userId: string, newPassword: string): Promise<UserRecord> {
  const user = await getUserById(userId);
  if (!user) throw new AppError("NOT_FOUND");
  if (!passwordSchema.safeParse(newPassword).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
  const passwordHash = await hashPassword(newPassword);
  const updated = { ...user, passwordHash, updatedAt: new Date().toISOString() };
  await saveUser(updated);
  await revokeUserSessions(userId);
  return updated;
}

/** Issues a single-use password reset token stored in Redis (15 min TTL). */
export async function issueResetTokenForEmail(email: string): Promise<{ token: string; url: string; userId: string } | null> {
  const user = await getUserByEmail(email);
  if (!user || !user.isActive) return null;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await getRedis().set(rk(`reset:${tokenHash}`), JSON.stringify({ userId: user.id, email: user.email }), {
    ex: RESET_TTL_SECONDS,
  });
  const url = `${env.appUrl}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=recovery`;
  return { token, url, userId: user.id };
}

export async function consumeResetToken(token: string): Promise<{ userId: string; email: string } | null> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const key = rk(`reset:${tokenHash}`);
  const raw = await getRedis().getdel(key);
  if (!raw) return null;
  return parseJson<{ userId: string; email: string }>(raw);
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
  const issued = await issueResetTokenForEmail(staff.email);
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
