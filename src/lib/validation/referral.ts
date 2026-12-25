import { z } from "zod";

export const MAX_FIELD = 128;
export const HARD_BULK_LIMIT = 500;
export const PHONE_RE = /^\+?[0-9]{6,15}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
/** Mirrors private.has_disallowed_chars(): only printable ASCII (U+0020–U+007E) is allowed. */
const DISALLOWED_RE = /[^\x20-\x7e]/;

/** Mirrors private.norm_key(): NFKC, trim, collapse space runs, uppercase. */
export function normalizeKey(value: string): string {
  return value.normalize("NFKC").replace(/^ +| +$/g, "").replace(/ {2,}/g, " ").toUpperCase();
}

export function textFieldError(prefix: "USER_ID" | "REFERRAL", value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return `${prefix}_REQUIRED`;
  if (CONTROL_RE.test(value) || DISALLOWED_RE.test(value)) return `${prefix}_INVALID`;
  if (value.replace(/^ +| +$/g, "").length > MAX_FIELD) return `${prefix}_TOO_LONG`;
  return null;
}

export function phoneError(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return "PHONE_REQUIRED";
  if (!PHONE_RE.test(value.replace(/^ +| +$/g, ""))) return "PHONE_INVALID";
  return null;
}

export function rowError(row: { userId: unknown; phoneNumber: unknown; referral: unknown }): string | null {
  return textFieldError("USER_ID", row.userId) ?? phoneError(row.phoneNumber) ?? textFieldError("REFERRAL", row.referral);
}

/** Idempotency key: client generated, URL-safe, 8–128 chars. */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);

/**
 * Request shape only. Field rules are enforced (identically) by PostgreSQL so
 * invalid rows are recorded as attempts; actor/owner fields are stripped.
 */
export const memberRowSchema = z.object({
  userId: z.string().max(4096),
  phoneNumber: z.string().max(4096),
  referral: z.string().max(4096),
});
export type MemberRowInput = z.infer<typeof memberRowSchema>;

export const singleSubmitSchema = memberRowSchema.extend({ idempotencyKey: idempotencyKeySchema });

export const bulkSubmitSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(HARD_BULK_LIMIT),
  idempotencyKey: idempotencyKeySchema,
});

/** Client form schema with friendly messages (server still re-validates in SQL). */
export const memberFormSchema = z
  .object({ userId: z.string(), phoneNumber: z.string(), referral: z.string() })
  .superRefine((v, ctx) => {
    const u = textFieldError("USER_ID", v.userId);
    if (u) ctx.addIssue({ code: "custom", path: ["userId"], message: u });
    const p = phoneError(v.phoneNumber);
    if (p) ctx.addIssue({ code: "custom", path: ["phoneNumber"], message: p });
    const r = textFieldError("REFERRAL", v.referral);
    if (r) ctx.addIssue({ code: "custom", path: ["referral"], message: r });
  });

export interface ParsedBulkRow {
  row: number;
  line: number;
  raw: string;
  userId: string;
  phoneNumber: string;
  referral: string;
  error: string | null;
}

const HEADER_RE = /^\s*user\s*id\s*[,\t;]\s*(nomor\s*hp|no\.?\s*hp|phone)/i;

/**
 * Parses multiline `UserID,Nomor HP,Referral` text (tabs from spreadsheet paste
 * are accepted as separators). Blank lines are skipped; an optional header line
 * is ignored. Values are kept as typed (phones keep leading zeros).
 */
export function parseBulkText(text: string): ParsedBulkRow[] {
  const out: ParsedBulkRow[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let row = 0;
  lines.forEach((raw, i) => {
    if (raw.trim() === "") return;
    if (row === 0 && HEADER_RE.test(raw)) return;
    row += 1;
    const sep = raw.includes("\t") ? "\t" : ",";
    const parts = raw.split(sep).map((p) => p.replace(/^ +| +$/g, ""));
    if (parts.length !== 3) {
      out.push({ row, line: i + 1, raw, userId: parts[0] ?? "", phoneNumber: parts[1] ?? "", referral: parts.slice(2).join(sep), error: "COLUMN_COUNT" });
      return;
    }
    const [userId, phoneNumber, referral] = parts as [string, string, string];
    out.push({ row, line: i + 1, raw, userId, phoneNumber, referral, error: rowError({ userId, phoneNumber, referral }) });
  });
  return out;
}

/** Detects duplicates of the same normalized pair inside one batch (first occurrence wins). */
export function markInBatchDuplicates(rows: ParsedBulkRow[]): Set<number> {
  const seen = new Set<string>();
  const dup = new Set<number>();
  for (const r of rows) {
    if (r.error) continue;
    const k = `${normalizeKey(r.userId)}\u0000${normalizeKey(r.referral)}`;
    if (seen.has(k)) dup.add(r.row);
    else seen.add(k);
  }
  return dup;
}
