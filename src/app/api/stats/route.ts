import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { errorResponse, json, uuidRe } from "@/lib/server/http";
import { getDashboardStats } from "@/lib/server/stats";

export async function GET(req: NextRequest) {
  try {
    const { access, supabase } = await authorize();
    const staff = req.nextUrl.searchParams.get("staff");
    const scope = access.role === "superadmin" ? (staff && uuidRe.test(staff) ? staff : undefined) : access.userId;
    return json(await getDashboardStats(supabase, scope));
  } catch (e) {
    return errorResponse(e);
  }
}
