import "server-only";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRedis, rk } from "@/lib/redis/client";
import { getUserById, parseJson, type Role } from "@/lib/redis/store";
import { AppError } from "@/lib/errors";

export type { Role };

export const SESSION_COOKIE = "rms_session";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface Access {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
}

interface SessionRecord {
  userId: string;
  createdAt: string;
}

export const homeFor = (role: Role) => (role === "superadmin" ? "/admin/dashboard" : "/staff/dashboard");

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

/** Creates a Redis-backed session and sets the HttpOnly cookie. */
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const redis = getRedis();
  const rec: SessionRecord = { userId, createdAt: new Date().toISOString() };
  await Promise.all([
    redis.set(rk(`session:${tokenHash}`), JSON.stringify(rec), { ex: SESSION_TTL_SECONDS }),
    redis.sadd(rk(`user_sessions:${userId}`), tokenHash),
  ]);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions);
  return token;
}

/** Issues a session token without touching Next cookies() (for Route Handlers). */
export async function issueSessionToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const redis = getRedis();
  const rec: SessionRecord = { userId, createdAt: new Date().toISOString() };
  await Promise.all([
    redis.set(rk(`session:${tokenHash}`), JSON.stringify(rec), { ex: SESSION_TTL_SECONDS }),
    redis.sadd(rk(`user_sessions:${userId}`), tokenHash),
  ]);
  return token;
}

/** Destroys the current session in Redis and clears the cookie. */
export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const tokenHash = hashToken(token);
    const redis = getRedis();
    const raw = await redis.get(rk(`session:${tokenHash}`));
    const sess = parseJson<SessionRecord>(raw);
    await redis.del(rk(`session:${tokenHash}`));
    if (sess?.userId) {
      await redis.srem(rk(`user_sessions:${sess.userId}`), tokenHash);
    }
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** Revokes ALL active sessions for a user (used on deactivation / password change). */
export async function revokeUserSessions(userId: string): Promise<void> {
  const redis = getRedis();
  const setKey = rk(`user_sessions:${userId}`);
  const hashes = await redis.smembers<string[]>(setKey);
  if (hashes.length) {
    await redis.del(...hashes.map((h) => rk(`session:${h}`)));
  }
  await redis.del(setKey);
}

/**
 * Loads the caller's session from Redis and checks their live profile (role + isActive).
 * Inactive accounts are immediately detected on the very next request.
 */
export const getAccess = cache(async (): Promise<Access | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const raw = await getRedis().get(rk(`session:${tokenHash}`));
  const sess = parseJson<SessionRecord>(raw);
  if (!sess?.userId) return null;
  const user = await getUserById(sess.userId);
  if (!user) return null;
  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
  };
});

/** Page guard: redirects instead of throwing. */
export async function requirePage(role?: Role): Promise<{ access: Access }> {
  const access = await getAccess();
  if (!access) redirect("/login");
  if (!access.isActive) redirect("/auth/inactive");
  if (role && access.role !== role) redirect(homeFor(access.role));
  return { access };
}

/** Action/API guard: throws AppError (401/403). */
export async function authorize(role?: Role): Promise<{ access: Access }> {
  const access = await getAccess();
  if (!access) throw new AppError("UNAUTHENTICATED");
  if (!access.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (role && access.role !== role) throw new AppError("FORBIDDEN");
  return { access };
}
