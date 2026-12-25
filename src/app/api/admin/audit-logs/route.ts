import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { errorResponse, json } from "@/lib/server/http";
import { listAudit } from "@/lib/server/audit";

export async function GET(req: NextRequest) {
  try {
    const { supabase } = await authorize("superadmin");
    const sp = req.nextUrl.searchParams;
    const before = Number(sp.get("before"));
    return json(
      await listAudit(supabase, {
        action: sp.get("action") ?? undefined,
        entityType: sp.get("entityType") ?? undefined,
        actorOrEntity: sp.get("subject") ?? undefined,
        before: Number.isInteger(before) && before > 0 ? before : undefined,
        pageSize: Math.min(Math.max(Number(sp.get("pageSize")) || 25, 1), 100),
      }),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
