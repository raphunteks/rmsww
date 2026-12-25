import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson, uuidRe } from "@/lib/server/http";
import { memberRowSchema } from "@/lib/validation/referral";
import { adminSoftDelete, adminUpdateMember } from "@/lib/server/referrals";

async function idOf(ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
  return id;
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const id = await idOf(ctx);
    const { supabase } = await authorize("superadmin");
    await adminUpdateMember(supabase, id, memberRowSchema.parse(await readJson(req, 4_096)));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const id = await idOf(ctx);
    const { supabase } = await authorize("superadmin");
    await adminSoftDelete(supabase, id);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
