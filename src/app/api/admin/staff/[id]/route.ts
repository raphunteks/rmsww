import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson, uuidRe } from "@/lib/server/http";
import { updateStaff, updateStaffSchema } from "@/lib/server/staff";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
    const { supabase } = await authorize("superadmin");
    await updateStaff(supabase, id, updateStaffSchema.parse(await readJson(req, 2_048)));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
