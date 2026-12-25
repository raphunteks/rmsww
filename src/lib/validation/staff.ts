import { z } from "zod";

/** Staff login UserID ("username" in code). Stored lowercase. */
export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

/** Trims and lowercases a raw staff UserID input. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** Returns a FIELD_MESSAGES code, or null when the (raw) value is a valid UserID. */
export function usernameError(value: unknown): "USERNAME_REQUIRED" | "USERNAME_INVALID" | null {
  if (typeof value !== "string" || value.trim() === "") return "USERNAME_REQUIRED";
  return USERNAME_RE.test(normalizeUsername(value)) ? null : "USERNAME_INVALID";
}

export const usernameSchema = z.string().trim().toLowerCase().regex(USERNAME_RE);

/** Optional email: missing / "" / whitespace -> null; otherwise a lowercase email. */
export const optionalEmailSchema = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim().toLowerCase())
  .pipe(z.union([z.literal("").transform(() => null), z.email().max(254)]));

/** Login identifier: contains "@" -> email lookup, otherwise UserID lookup. */
export function parseLoginIdentifier(raw: unknown): { kind: "email" | "username"; value: string } | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (!value || value.length > 254) return null;
  if (value.includes("@")) {
    return z.email().safeParse(value).success ? { kind: "email", value } : null;
  }
  return USERNAME_RE.test(value) ? { kind: "username", value } : null;
}

/** Derives a valid UserID from an email local part (bootstrap / migration helper). */
export function usernameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").toLowerCase().replace(/[^a-z0-9._-]+/g, "").slice(0, 32);
  return USERNAME_RE.test(local) ? local : "superadmin";
}
