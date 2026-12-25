import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors";
import { HARD_BULK_LIMIT } from "@/lib/validation/referral";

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

function asBatch(data: unknown): BatchResult {
  const d = data as BatchResult | null;
  if (!d || !Array.isArray(d.results) || !d.summary) throw new AppError("INTERNAL_SERVER_ERROR");
  return d;
}

/** Only the canonical fields are forwarded; any actor/owner fields are dropped. */
function pickRow(row: unknown) {
  if (!row || typeof row !== "object") return row; // DB reports ROW_INVALID
  const r = row as Record<string, unknown>;
  return { userId: r.userId, phoneNumber: r.phoneNumber, referral: r.referral };
}

export async function submitSingle(
  supabase: ServerSupabase,
  input: { userId: string; phoneNumber: string; referral: string; idempotencyKey: string },
): Promise<BatchResult> {
  const { data, error } = await supabase.rpc("submit_referral", {
    p_user_id: input.userId,
    p_phone_number: input.phoneNumber,
    p_referral: input.referral,
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) throw fromDbError(error);
  return asBatch(data);
}

export async function submitBulk(supabase: ServerSupabase, rows: unknown[], idempotencyKey: string): Promise<BatchResult> {
  if (rows.length === 0 || rows.length > HARD_BULK_LIMIT) throw new AppError("INVALID_INPUT", "BATCH_TOO_LARGE");
  const { data, error } = await supabase.rpc("submit_referrals_bulk", {
    p_rows: rows.map(pickRow) as never,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw fromDbError(error);
  return asBatch(data);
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

/** Keyset pagination on (created_at, id); RLS scopes rows to the caller. */
export async function listMembers(supabase: ServerSupabase, f: ListFilters) {
  const cursor = decodeCursor(f.cursor);
  const { data, error } = await supabase.rpc("list_referrals", {
    p_search: f.search?.slice(0, 128) || undefined,
    p_status: f.status ?? "active",
    p_owner: f.ownerId,
    p_from: f.from,
    p_to: f.to,
    p_cursor_created_at: cursor?.createdAt,
    p_cursor_id: cursor?.id,
    p_limit: f.pageSize + 1,
  });
  if (error) throw fromDbError(error);
  const rows = (data ?? []).map(
    (r): MemberRow => ({
      id: r.id,
      userId: r.user_id,
      phoneNumber: r.phone_number,
      referral: r.referral_code,
      createdByLabel: r.created_by_name,
      ownerId: r.owner_id,
      ownerName: r.owner_name ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      status: r.deleted_at ? "deleted" : "active",
    }),
  );
  const hasMore = rows.length > f.pageSize;
  const page = hasMore ? rows.slice(0, f.pageSize) : rows;
  const last = page[page.length - 1];
  return { rows: page, nextCursor: hasMore && last ? encodeCursor(last) : null };
}

// ---- Superadmin mutations (all audited in SQL) ----
export async function adminUpdateMember(
  supabase: ServerSupabase,
  id: string,
  v: { userId: string; phoneNumber: string; referral: string },
) {
  const { error } = await supabase.rpc("admin_update_referral", {
    p_id: id,
    p_user_id: v.userId,
    p_phone_number: v.phoneNumber,
    p_referral: v.referral,
  });
  if (error) throw fromDbError(error);
}

export async function adminSoftDelete(supabase: ServerSupabase, id: string) {
  const { error } = await supabase.rpc("admin_soft_delete_referral", { p_id: id });
  if (error) throw fromDbError(error);
}

export async function adminRestore(supabase: ServerSupabase, id: string) {
  const { error } = await supabase.rpc("admin_restore_referral", { p_id: id });
  if (error) throw fromDbError(error);
}

export async function adminTransfer(supabase: ServerSupabase, id: string, newOwnerId: string) {
  const { error } = await supabase.rpc("admin_transfer_referral", { p_id: id, p_new_owner: newOwnerId });
  if (error) throw fromDbError(error);
}
