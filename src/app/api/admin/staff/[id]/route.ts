import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson, uuidRe } from "@/lib/server/http";
import { staffInputError, updateStaff, updateStaffSchema } from "@/lib/server/staff";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
    const { access } = await authorize("superadmin");
    const parsed = updateStaffSchema.safeParse(await readJson(req, 2_048));
    if (!parsed.success) throw staffInputError(parsed.error);
    await updateStaff(access, id.toLowerCase(), parsed.data);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
