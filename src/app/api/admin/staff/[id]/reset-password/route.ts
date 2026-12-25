import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, uuidRe } from "@/lib/server/http";
import { sendPasswordReset } from "@/lib/server/staff";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
    const { supabase } = await authorize("superadmin");
    await sendPasswordReset(supabase, id);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
