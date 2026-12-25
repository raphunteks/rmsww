import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/server/http";
import { adminBulkRestore, adminBulkSoftDelete } from "@/lib/server/referrals";
import { memberBulkRequestSchema } from "@/features/members/bulk-schema";

/** Bulk soft delete / restore of member rows. Body: { action: "delete" | "restore", ids: uuid[] (1–200, unique) }. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { access } = await authorize("superadmin");
    const body = memberBulkRequestSchema.parse(await readJson(req, 64_000));
    const res = body.action === "delete" ? await adminBulkSoftDelete(access, body.ids) : await adminBulkRestore(access, body.ids);
    return json({ ok: true, affected: res.affected, skipped: res.skipped });
  } catch (e) {
    return errorResponse(e);
  }
}
