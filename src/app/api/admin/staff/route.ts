import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/server/http";
import { createStaff, createStaffSchema, listStaff } from "@/lib/server/staff";

export async function GET() {
  try {
    const { supabase } = await authorize("superadmin");
    return json({ staff: await listStaff(supabase) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { supabase } = await authorize("superadmin");
    const parsed = createStaffSchema.safeParse(await readJson(req, 4_096));
    if (!parsed.success) throw new AppError("INVALID_INPUT", parsed.error.issues.some((i) => i.path[0] === "password") ? "PASSWORD_WEAK" : undefined);
    return json({ id: await createStaff(supabase, parsed.data) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
