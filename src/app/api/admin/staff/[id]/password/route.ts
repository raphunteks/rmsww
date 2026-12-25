import type { NextRequest } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson, uuidRe } from "@/lib/server/http";
import { setStaffPassword } from "@/lib/server/staff";

const bodySchema = z.object({ password: z.string().max(200) });

/** Superadmin sets a staff password directly. Body: { password }. Revokes the user's sessions. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
    const { access } = await authorize("superadmin");
    const parsed = bodySchema.safeParse(await readJson(req, 1_024));
    if (!parsed.success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
    await setStaffPassword(access, id.toLowerCase(), parsed.data.password);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
