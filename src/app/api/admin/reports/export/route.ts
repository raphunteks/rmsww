import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { errorResponse, uuidRe } from "@/lib/server/http";
import { exportMembers, exportSummary, logExport } from "@/lib/server/exports";
import { parseMemberFilters } from "@/features/members/filters";
import { resolvePeriod } from "@/features/reports/period";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIME = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export async function GET(req: NextRequest) {
  try {
    const { access } = await authorize("superadmin");
    const tz = await getViewerTimeZone();
    const sp = Object.fromEntries(req.nextUrl.searchParams);
    const format = sp.format === "xlsx" ? "xlsx" : "csv";
    const stamp = new Date().toISOString().slice(0, 10);
    let body: Buffer;
    let name: string;
    if (sp.type === "summary") {
      const p = resolvePeriod({ period: "custom", from: sp.from, to: sp.to }, tz);
      const staffId = sp.staff && uuidRe.test(sp.staff) ? sp.staff : undefined;
      body = await exportSummary(access, { from: p.from, to: p.to, staffId }, format, tz);
      name = `laporan-rms-${p.from}_${p.to}.${format}`;
      await logExport(access, "export.report", { format, from: p.from, to: p.to, staff: staffId ?? null, timezone: tz });
    } else {
      const f = parseMemberFilters(sp, tz);
      const out = await exportMembers(access, f, format, tz);
      body = out.body;
      name = `data-member-rms-${stamp}.${format}`;
      await logExport(access, "export.referrals", {
        format,
        timezone: tz,
        rows: out.count,
        truncated: out.truncated,
        filters: { ...f, search: f.search ? "[set]" : null },
      });
    }
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": MIME[format],
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
