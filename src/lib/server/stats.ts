import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors";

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
  email: string;
  role: "superadmin" | "staff";
  isActive: boolean;
  accepted: number;
  duplicate: number;
  invalid: number;
  activeOwned: number;
}

export async function getDashboardStats(supabase: ServerSupabase, staffId?: string): Promise<DashboardStats> {
  const { data, error } = await supabase.rpc("get_dashboard_stats", { p_staff: staffId });
  if (error) throw fromDbError(error);
  return data as unknown as DashboardStats;
}

export async function getTrend(supabase: ServerSupabase, from: string, to: string, staffId?: string): Promise<TrendPoint[]> {
  const { data, error } = await supabase.rpc("get_submission_trend", { p_from: from, p_to: to, p_staff: staffId });
  if (error) throw fromDbError(error);
  return (data ?? []).map((r) => ({
    day: r.day,
    accepted: Number(r.accepted),
    duplicate: Number(r.duplicate),
    invalid: Number(r.invalid),
  }));
}

export async function getStaffPerformance(supabase: ServerSupabase, from: string, to: string): Promise<StaffPerformance[]> {
  const { data, error } = await supabase.rpc("get_staff_performance", { p_from: from, p_to: to });
  if (error) throw fromDbError(error);
  return (data ?? []).map((r) => ({
    staffId: r.staff_id,
    fullName: r.full_name,
    email: r.email,
    role: r.role,
    isActive: r.is_active,
    accepted: Number(r.accepted),
    duplicate: Number(r.duplicate),
    invalid: Number(r.invalid),
    activeOwned: Number(r.active_owned),
  }));
}

export async function getSettings(supabase: ServerSupabase) {
  const { data, error } = await supabase.from("app_settings").select("key, value, updated_at");
  if (error) throw fromDbError(error);
  const map = new Map((data ?? []).map((r) => [r.key, r.value]));
  return {
    timezone: (map.get("timezone") as string) ?? "Asia/Makassar",
    pageSize: Number(map.get("page_size") ?? 25),
    bulkLimit: Math.min(Number(map.get("bulk_limit") ?? 500), 500),
    submitRatePerMinute: Number(map.get("submit_rate_per_minute") ?? 30),
  };
}
export type AppSettings = Awaited<ReturnType<typeof getSettings>>;
