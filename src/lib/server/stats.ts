import "server-only";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { getRedis, rk } from "@/lib/redis/client";
import {
  DELETED_ACCOUNT_LABEL,
  getAllUsers,
  getAttemptsByIds,
  getReferralsByIds,
  getUserById,
  writeAudit,
} from "@/lib/redis/store";
import type { Access } from "@/lib/auth/session";
import { addDays, dayStartUtc, DEFAULT_TZ, todayIn } from "@/lib/format";
import { AppError } from "@/lib/errors";

export interface DashboardStats {
  activeRecords: number;
  deletedRecords: number;
  uniqueUserIds: number;
  uniqueReferrals: number;
  acceptedToday: number;
  acceptedWeek: number;
  acceptedMonth: number;
  duplicateToday: number;
  duplicateMonth: number;
  invalidToday: number;
  activeStaff: number;
  timezone: string;
}

export interface TrendPoint {
  day: string;
  accepted: number;
  duplicate: number;
  invalid: number;
}

export interface StaffPerformance {
  staffId: string;
  fullName: string;
  username: string | null;
  email: string | null;
  role: "superadmin" | "staff";
  isActive: boolean;
  accepted: number;
  duplicate: number;
  invalid: number;
  activeOwned: number;
  /** True only for the aggregate row of permanently deleted accounts. */
  deleted?: boolean;
}

/** staffId of the single aggregate row that collects attempts of deleted accounts. */
export const DELETED_STAFF_ROW_ID = "deleted";

export interface AppSettings {
  pageSize: number;
  bulkLimit: number;
  submitRatePerMinute: number;
}

const VALID_PAGE_SIZES = new Set([10, 25, 50, 100]);

export async function getSettings(): Promise<AppSettings> {
  const raw = (await getRedis().hgetall<Record<string, unknown>>(rk("settings"))) ?? {};
  const pageSize = Number(raw.page_size ?? 25);
  const bulkLimit = Math.min(Math.max(Number(raw.bulk_limit ?? 500), 1), 500);
  const submitRatePerMinute = Math.min(Math.max(Number(raw.submit_rate_per_minute ?? 30), 1), 600);
  return {
    pageSize: VALID_PAGE_SIZES.has(pageSize) ? pageSize : 25,
    bulkLimit: Number.isFinite(bulkLimit) ? bulkLimit : 500,
    submitRatePerMinute: Number.isFinite(submitRatePerMinute) ? submitRatePerMinute : 30,
  };
}

export async function updateSetting(access: Access, key: string, value: unknown): Promise<void> {
  const actor = await getUserById(access.userId);
  if (!actor || !actor.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (actor.role !== "superadmin") throw new AppError("FORBIDDEN");

  const redis = getRedis();
  const prev = await redis.hget(rk("settings"), key);

  if (key === "page_size" || key === "bulk_limit" || key === "submit_rate_per_minute") {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(n)) throw new AppError("INVALID_INPUT", "NUMBER_INVALID");
    if (
      (key === "page_size" && !VALID_PAGE_SIZES.has(n)) ||
      (key === "bulk_limit" && (n < 1 || n > 500)) ||
      (key === "submit_rate_per_minute" && (n < 1 || n > 600))
    ) {
      throw new AppError("INVALID_INPUT", "NUMBER_OUT_OF_RANGE");
    }
    await redis.hset(rk("settings"), { [key]: String(n) });
  } else {
    throw new AppError("INVALID_INPUT", "SETTING_UNKNOWN");
  }

  await writeAudit({
    actorId: actor.id,
    action: "settings.updated",
    entityType: "app_setting",
    entityId: key,
    oldValues: { value: prev === null || prev === undefined ? null : String(prev) },
    newValues: { value: String(value) },
  });
}

/** ISO week starts Monday (matches PostgreSQL date_trunc('week', ...)). */
function startOfWeekDay(today: string): string {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDays(today, offset);
}

/**
 * `tz` = zona waktu tampilan perangkat (cookie rms_tz). Batas "hari ini",
 * "minggu ini", dan "bulan ini" dihitung di zona tersebut; data tetap UTC.
 */
export async function getDashboardStats(access: Access, requestedStaffId?: string, tz: string = DEFAULT_TZ): Promise<DashboardStats> {
  const caller = await getUserById(access.userId);
  if (!caller || !caller.isActive) throw new AppError("ACCOUNT_INACTIVE");
  const isAdmin = caller.role === "superadmin";
  const scopeStaffId = isAdmin ? requestedStaffId : caller.id;
  const today = todayIn(tz);
  const weekDay = startOfWeekDay(today);
  const monthDay = `${today.slice(0, 8)}01`;

  const todayMs = Date.parse(dayStartUtc(today, tz));
  const weekMs = Date.parse(dayStartUtc(weekDay, tz));
  const monthMs = Date.parse(dayStartUtc(monthDay, tz));
  const sinceMs = Math.min(weekMs, monthMs);

  const redis = getRedis();
  const refZset = scopeStaffId ? rk(`refs:owner:${scopeStaffId}`) : rk("refs:all");
  const attZset = scopeStaffId ? rk(`attempts:staff:${scopeStaffId}`) : rk("attempts:all");

  const [refIds, attIds, users] = await Promise.all([
    redis.zrange<string[]>(refZset, 0, -1),
    redis.zrange<string[]>(attZset, sinceMs, "+inf", { byScore: true }),
    isAdmin ? getAllUsers() : Promise.resolve([]),
  ]);

  const [refs, attempts] = await Promise.all([getReferralsByIds(refIds), getAttemptsByIds(attIds)]);

  let activeRecords = 0;
  let deletedRecords = 0;
  const uniqueUsers = new Set<string>();
  const uniqueRefs = new Set<string>();

  for (const r of refs) {
    if (scopeStaffId && r.ownerId !== scopeStaffId) continue;
    if (r.deletedAt) {
      deletedRecords += 1;
    } else {
      activeRecords += 1;
      uniqueUsers.add(r.userIdNormalized);
      uniqueRefs.add(r.referralNormalized);
    }
  }

  let acceptedToday = 0;
  let acceptedWeek = 0;
  let acceptedMonth = 0;
  let duplicateToday = 0;
  let duplicateMonth = 0;
  let invalidToday = 0;

  for (const a of attempts) {
    const ms = Date.parse(a.createdAt);
    if (a.status === "accepted") {
      if (ms >= todayMs) acceptedToday += 1;
      if (ms >= weekMs) acceptedWeek += 1;
      if (ms >= monthMs) acceptedMonth += 1;
    } else if (a.status === "duplicate") {
      if (ms >= todayMs) duplicateToday += 1;
      if (ms >= monthMs) duplicateMonth += 1;
    } else if (a.status === "invalid") {
      if (ms >= todayMs) invalidToday += 1;
    }
  }

  const activeStaff = users.filter((u) => u.isActive && u.role === "staff").length;

  return {
    activeRecords,
    deletedRecords,
    uniqueUserIds: uniqueUsers.size,
    uniqueReferrals: uniqueRefs.size,
    acceptedToday,
    acceptedWeek,
    acceptedMonth,
    duplicateToday,
    duplicateMonth,
    invalidToday,
    activeStaff,
    timezone: tz,
  };
}

export async function getTrend(
  access: Access,
  from: string,
  to: string,
  requestedStaffId?: string,
  tz: string = DEFAULT_TZ,
): Promise<TrendPoint[]> {
  const caller = await getUserById(access.userId);
  if (!caller || !caller.isActive) throw new AppError("ACCOUNT_INACTIVE");
  const scopeStaffId = caller.role === "superadmin" ? requestedStaffId : caller.id;

  const d0 = from <= to ? from : to;
  const maxD1 = addDays(d0, 366);
  const rawD1 = from <= to ? to : from;
  const d1 = rawD1 <= maxD1 ? rawD1 : maxD1;

  const fromMs = Date.parse(dayStartUtc(d0, tz));
  const toExclusiveMs = Date.parse(dayStartUtc(addDays(d1, 1), tz));

  const attZset = scopeStaffId ? rk(`attempts:staff:${scopeStaffId}`) : rk("attempts:all");
  const attIds = await getRedis().zrange<string[]>(attZset, fromMs, toExclusiveMs - 1, { byScore: true });
  const attempts = await getAttemptsByIds(attIds);

  const buckets = new Map<string, { accepted: number; duplicate: number; invalid: number }>();
  for (let cur = d0; cur <= d1; cur = addDays(cur, 1)) {
    buckets.set(cur, { accepted: 0, duplicate: 0, invalid: 0 });
  }

  for (const a of attempts) {
    const day = format(new TZDate(a.createdAt, tz), "yyyy-MM-dd");
    const b = buckets.get(day);
    if (!b) continue;
    if (a.status === "accepted") b.accepted += 1;
    else if (a.status === "duplicate") b.duplicate += 1;
    else if (a.status === "invalid") b.invalid += 1;
  }

  return [...buckets.entries()].map(([day, counts]) => ({ day, ...counts }));
}

export async function getStaffPerformance(
  access: Access,
  from: string,
  to: string,
  tz: string = DEFAULT_TZ,
): Promise<StaffPerformance[]> {
  const caller = await getUserById(access.userId);
  if (!caller || !caller.isActive) throw new AppError("ACCOUNT_INACTIVE");
  const isAdmin = caller.role === "superadmin";

  const d0 = from <= to ? from : to;
  const d1 = from <= to ? to : from;

  const fromMs = Date.parse(dayStartUtc(d0, tz));
  const toExclusiveMs = Date.parse(dayStartUtc(addDays(d1, 1), tz));

  const redis = getRedis();
  const users = isAdmin ? await getAllUsers() : [caller];

  const attZset = isAdmin ? rk("attempts:all") : rk(`attempts:staff:${caller.id}`);
  const refZset = isAdmin ? rk("refs:all") : rk(`refs:owner:${caller.id}`);

  const [attIds, refIds] = await Promise.all([
    redis.zrange<string[]>(attZset, fromMs, toExclusiveMs - 1, { byScore: true }),
    redis.zrange<string[]>(refZset, 0, -1),
  ]);

  const [attempts, refs] = await Promise.all([getAttemptsByIds(attIds), getReferralsByIds(refIds)]);

  const attByStaff = new Map<string, { accepted: number; duplicate: number; invalid: number }>();
  for (const a of attempts) {
    const cur = attByStaff.get(a.staffId) ?? { accepted: 0, duplicate: 0, invalid: 0 };
    if (a.status === "accepted") cur.accepted += 1;
    else if (a.status === "duplicate") cur.duplicate += 1;
    else if (a.status === "invalid") cur.invalid += 1;
    attByStaff.set(a.staffId, cur);
  }

  const ownedByStaff = new Map<string, number>();
  for (const r of refs) {
    if (!r.deletedAt) ownedByStaff.set(r.ownerId, (ownedByStaff.get(r.ownerId) ?? 0) + 1);
  }

  const rows: StaffPerformance[] = users.map((u) => {
    const a = attByStaff.get(u.id) ?? { accepted: 0, duplicate: 0, invalid: 0 };
    return {
      staffId: u.id,
      fullName: u.fullName,
      username: u.username ?? null,
      email: u.email ?? null,
      role: u.role,
      isActive: u.isActive,
      accepted: a.accepted,
      duplicate: a.duplicate,
      invalid: a.invalid,
      activeOwned: ownedByStaff.get(u.id) ?? 0,
    };
  });

  // Attempts (and, defensively, owned records) of permanently deleted accounts are aggregated
  // into ONE "(akun dihapus)" row so per-staff rows always add up to the totals.
  if (isAdmin) {
    const known = new Set(users.map((u) => u.id));
    const gone = { accepted: 0, duplicate: 0, invalid: 0, activeOwned: 0 };
    for (const [staffId, a] of attByStaff) {
      if (known.has(staffId)) continue;
      gone.accepted += a.accepted;
      gone.duplicate += a.duplicate;
      gone.invalid += a.invalid;
    }
    for (const [ownerId, n] of ownedByStaff) if (!known.has(ownerId)) gone.activeOwned += n;
    if (gone.accepted + gone.duplicate + gone.invalid + gone.activeOwned > 0) {
      rows.push({
        staffId: DELETED_STAFF_ROW_ID,
        fullName: DELETED_ACCOUNT_LABEL,
        username: null,
        email: null,
        role: "staff",
        isActive: false,
        deleted: true,
        ...gone,
      });
    }
  }

  return rows.sort((a, b) => b.accepted - a.accepted || a.fullName.localeCompare(b.fullName));
}
