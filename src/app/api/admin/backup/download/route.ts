import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { errorResponse } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { writeAudit } from "@/lib/redis/store";
import { buildBackupFiles } from "@/lib/server/backup/monitor";
import { RMSDB_EXT } from "@/lib/server/backup/format";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Superadmin download of the current database: ?format=rmsdb (restorable) or ?format=xlsx (readable). */
export async function GET(req: NextRequest) {
  try {
    const { access } = await authorize("superadmin");
    await limit(`backup-download:${access.userId}`, 10, 60);
    const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "rmsdb";
    const { base, xlsx, rmsdb, encrypted, snap } = await buildBackupFiles();
    const body = format === "xlsx" ? xlsx : rmsdb;
    const name = format === "xlsx" ? `${base}.xlsx` : `${base}${RMSDB_EXT}`;
    await writeAudit({
      actorId: access.userId,
      action: "backup.downloaded",
      entityType: "backup",
      entityId: null,
      metadata: { format, encrypted: format === "rmsdb" ? encrypted : false, referrals: snap.referrals.length, users: snap.users.length },
    });
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
