import "server-only";
import ExcelJS from "exceljs";
import type { Access } from "@/lib/auth/session";
import { writeAudit } from "@/lib/redis/store";
import { toCsv } from "@/lib/csv";
import { formatDateTime, tzLabel } from "@/lib/format";
import type { Json } from "@/types/json";
import { listMembers, type ListFilters, type MemberRow } from "./referrals";
import { getStaffPerformance, getTrend } from "./stats";

export const EXPORT_ROW_CAP = 100_000;

export async function collectMembers(access: Access, f: Omit<ListFilters, "cursor" | "pageSize">) {
  const out: MemberRow[] = [];
  let cursor: string | undefined;
  do {
    const page = await listMembers(access, { ...f, cursor, pageSize: 1000 });
    out.push(...page.rows);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < EXPORT_ROW_CAP);
  return { rows: out.slice(0, EXPORT_ROW_CAP), truncated: Boolean(cursor) };
}

const MEMBER_HEADER = ["UserID", "Nomor HP", "Referral", "Diinput oleh", "Pemilik", "Status", "Dibuat"];

function memberValues(r: MemberRow, tz: string) {
  return [
    r.userId,
    r.phoneNumber,
    r.referral,
    r.createdByLabel,
    r.ownerName ?? "",
    r.status === "active" ? "Aktif" : "Dihapus",
    formatDateTime(r.createdAt, tz),
  ];
}

export async function buildWorkbook(sheets: { name: string; header: string[]; rows: unknown[][]; textCols?: number[] }[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "RMS";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow(s.header).font = { bold: true };
    for (const r of s.rows) ws.addRow(r.map((v) => (typeof v === "number" ? v : v === null || v === undefined ? "" : String(v))));
    for (const c of s.textCols ?? []) ws.getColumn(c).numFmt = "@";
    ws.columns.forEach((col) => (col.width = 20));
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function exportMembers(
  access: Access,
  f: Omit<ListFilters, "cursor" | "pageSize">,
  format: "csv" | "xlsx",
  tz: string,
) {
  const { rows, truncated } = await collectMembers(access, f);
  const values = rows.map((r) => memberValues(r, tz));
  const body =
    format === "csv"
      ? Buffer.from(toCsv(MEMBER_HEADER, values), "utf8")
      : await buildWorkbook([{ name: "Data Member", header: MEMBER_HEADER, rows: values, textCols: [1, 2, 3] }]);
  return { body, count: rows.length, truncated };
}

export async function exportSummary(
  access: Access,
  range: { from: string; to: string; staffId?: string },
  format: "csv" | "xlsx",
  tz: string,
) {
  const [trend, perf] = await Promise.all([
    getTrend(access, range.from, range.to, range.staffId, tz),
    getStaffPerformance(access, range.from, range.to, tz),
  ]);
  const staff = range.staffId ? perf.filter((p) => p.staffId === range.staffId) : perf;
  const trendHeader = [`Tanggal (${tzLabel(tz)})`, "Diterima", "Duplikat", "Tidak valid"];
  const trendRows = trend.map((t) => [t.day, t.accepted, t.duplicate, t.invalid]);
  const staffHeader = ["Nama", "Email", "Role", "Status", "Diterima", "Duplikat", "Tidak valid", "Data aktif dimiliki"];
  const staffRows = staff.map((p) => [
    p.fullName,
    p.email,
    p.role === "superadmin" ? "Superadmin" : "Staff",
    p.deleted ? "Dihapus" : p.isActive ? "Aktif" : "Nonaktif",
    p.accepted,
    p.duplicate,
    p.invalid,
    p.activeOwned,
  ]);
  if (format === "xlsx") {
    return buildWorkbook([
      { name: "Tren harian", header: trendHeader, rows: trendRows },
      { name: "Per staff", header: staffHeader, rows: staffRows },
    ]);
  }
  const csv = toCsv(trendHeader, trendRows) + "\r\n" + toCsv(staffHeader, staffRows).replace(/^\uFEFF/, "");
  return Buffer.from(csv, "utf8");
}

export async function logExport(
  access: Access,
  action: "export.referrals" | "export.report",
  metadata: Record<string, Json>,
) {
  await writeAudit({
    actorId: access.userId,
    action,
    entityType: action === "export.referrals" ? "referral" : "report",
    entityId: null,
    metadata,
  });
}
