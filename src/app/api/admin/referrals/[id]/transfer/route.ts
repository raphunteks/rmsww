import type { NextRequest } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson, uuidRe } from "@/lib/server/http";
import { adminTransfer } from "@/lib/server/referrals";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    if (!uuidRe.test(id)) throw new AppError("NOT_FOUND");
    const { supabase } = await authorize("superadmin");
    const { ownerId } = z.object({ ownerId: z.uuid() }).parse(await readJson(req, 1_024));
    await adminTransfer(supabase, id, ownerId);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
