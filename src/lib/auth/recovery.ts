import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Proof that the current session was created from a password-reset link.
 * /auth/confirm sets it after verifying a one-time Redis reset token; the
 * "new password" page and action require it, so an ordinary (possibly stolen)
 * session cannot change the password without knowing the current one.
 */
export const RECOVERY_COOKIE = "rms_recovery";
const TTL_SECONDS = 15 * 60;

function sign(payload: string) {
  return createHmac("sha256", env.sessionSecret).update(`rms-recovery:${payload}`).digest("base64url");
}

export function issueRecoveryToken(userId: string) {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = `${userId}.${exp}`;
  return { value: `${payload}.${sign(payload)}`, maxAge: TTL_SECONDS };
}

export function verifyRecoveryToken(token: string | undefined, userId: string): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [uid, exp, mac] = parts as [string, string, string];
  if (uid !== userId || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const expected = Buffer.from(sign(`${uid}.${exp}`));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const recoveryCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
