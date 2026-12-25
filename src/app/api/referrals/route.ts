import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/server/http";
import { singleSubmitSchema } from "@/lib/validation/referral";
import { listMembers, submitSingle } from "@/lib/server/referrals";
import { getSettings } from "@/lib/server/stats";
import { parseMemberFilters } from "@/features/members/filters";

/** POST: 201 accepted, 409 duplicate, 422 invalid. Actor/owner come from the session only. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { supabase } = await authorize();
    const body = singleSubmitSchema.parse(await readJson(req, 8_192));
    const res = await submitSingle(supabase, body);
    const row = res.results[0]!;
    if (row.status === "accepted") return json({ status: "accepted", message: "Data berhasil disimpan.", replayed: res.replayed }, 201);
    if (row.status === "duplicate")
      return json({ error: { code: "DUPLICATE_REFERRAL", message: "Data sudah terdaftar." }, replayed: res.replayed }, 409);
    return json({ error: { code: "INVALID_INPUT", message: "Data tidak valid.", detail: row.errorCode } }, 422);
  } catch (e) {
    return errorResponse(e);
  }
}

/** GET: scoped search (RLS), cursor pagination. Staff only ever see their own records. */
export async function GET(req: NextRequest) {
  try {
    const { access, supabase } = await authorize();
    const settings = await getSettings(supabase);
    const sp = Object.fromEntries(req.nextUrl.searchParams);
    const f = parseMemberFilters(sp, settings.timezone);
    const size = Math.min(Math.max(Number(sp.pageSize) || settings.pageSize, 1), 100);
    const page = await listMembers(supabase, {
      ...f,
      ownerId: access.role === "superadmin" ? f.ownerId : undefined,
      cursor: sp.cursor,
      pageSize: size,
    });
    return json(page);
  } catch (e) {
    return errorResponse(e);
  }
}
