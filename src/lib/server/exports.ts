import "server-only";
import ExcelJS from "exceljs";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors";
import { safeCell, toCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import { listMembers, type ListFilters, type MemberRow } from "./referrals";
import { getStaffPerformance, getTrend } from "./stats";

export const EXPORT_ROW_CAP = 100_000;

export async function collectMembers(supabase: ServerSupabase, f: Omit<ListFilters, "cursor" | "pageSize">) {
  const out: MemberRow[] = [];
  let cursor: string | undefined;
  do {
    const page = await listMembers(supabase, { ...f, cursor, pageSize: 1000 });
    out.push(...page.rows);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < EXPORT_ROW_CAP);
  return { rows: out.slice(0, EXPORT_ROW_CAP), truncated: Boolean(cursor) };
}

const MEMBER_HEADER = ["UserID", "Nomor HP", "Referral", "Diinput oleh", "Pemilik", "Status", "Dibuat"];

function memberValues(r: MemberRow, tz: string) {
  return [r.userId, r.phoneNumber, r.referral, r.createdByLabel, r.ownerName ?? "", r.status === "active" ? "Aktif" : "Dihapus", formatDateTime(r.createdAt, tz)];
}

export async function buildWorkbook(sheets: { name: string; header: string[]; rows: unknown[][]; textCols?: number[] }[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "RMS";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow(s.header).font = { bold: true };
    for (const r of s.rows) ws.addRow(r.map((v) => (typeof v === "number" ? v : safeCell(v))));
    // Keep phone/ID columns as text so leading zeros survive in Excel.
    for (const c of s.textCols ?? []) ws.getColumn(c).numFmt = "@";
    ws.columns.forEach((col) => (col.width = 20));
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function exportMembers(
  supabase: ServerSupabase,
  f: Omit<ListFilters, "cursor" | "pageSize">,
  format: "csv" | "xlsx",
  tz: string,
) {
  const { rows, truncated } = await collectMembers(supabase, f);
  const values = rows.map((r) => memberValues(r, tz));
  const body = format === "csv" ? Buffer.from(toCsv(MEMBER_HEADER, values), "utf8") : await buildWorkbook([{ name: "Data Member", header: MEMBER_HEADER, rows: values, textCols: [1, 2, 3] }]);
  return { body, count: rows.length, truncated };
}

export async function exportSummary(
  supabase: ServerSupabase,
  range: { from: string; to: string; staffId?: string },
  format: "csv" | "xlsx",
) {
  const [trend, perf] = await Promise.all([
    getTrend(supabase, range.from, range.to, range.staffId),
    getStaffPerformance(supabase, range.from, range.to),
  ]);
  const staff = range.staffId ? perf.filter((p) => p.staffId === range.staffId) : perf;
  const trendHeader = ["Tanggal (WITA)", "Diterima", "Duplikat", "Tidak valid"];
  const trendRows = trend.map((t) => [t.day, t.accepted, t.duplicate, t.invalid]);
  const staffHeader = ["Nama", "Email", "Role", "Status", "Diterima", "Duplikat", "Tidak valid", "Data aktif dimiliki"];
  const staffRows = staff.map((p) => [p.fullName, p.email, p.role === "superadmin" ? "Superadmin" : "Staff", p.isActive ? "Aktif" : "Nonaktif", p.accepted, p.duplicate, p.invalid, p.activeOwned]);
  if (format === "xlsx") {
    return buildWorkbook([
      { name: "Tren harian", header: trendHeader, rows: trendRows },
      { name: "Per staff", header: staffHeader, rows: staffRows },
    ]);
  }
  const csv = toCsv(trendHeader, trendRows) + "\r\n" + toCsv(staffHeader, staffRows).replace(/^\uFEFF/, "");
  return Buffer.from(csv, "utf8");
}

export async function logExport(supabase: ServerSupabase, action: "export.referrals" | "export.report", metadata: Record<string, unknown>) {
  const { error } = await supabase.rpc("admin_log_event", {
    p_action: action,
    p_entity_type: action === "export.referrals" ? "referral" : "report",
    p_entity_id: null as unknown as string,
    p_metadata: metadata as never,
  });
  if (error) throw fromDbError(error);
}
