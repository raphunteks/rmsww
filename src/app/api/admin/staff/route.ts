import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/server/http";
import {
  createStaff,
  createStaffSchema,
  deleteStaff,
  deleteStaffSchema,
  listStaff,
  staffInputError,
} from "@/lib/server/staff";

export async function GET() {
  try {
    const { access } = await authorize("superadmin");
    return json({ staff: await listStaff(access) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { access } = await authorize("superadmin");
    const parsed = createStaffSchema.safeParse(await readJson(req, 4_096));
    if (!parsed.success) throw staffInputError(parsed.error);
    return json({ id: await createStaff(access, parsed.data) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

/** Body: { ids: string[] (1–100 uuids), transferTo: uuid }. */
export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { access } = await authorize("superadmin");
    const parsed = deleteStaffSchema.safeParse(await readJson(req, 8_192));
    if (!parsed.success) throw staffInputError(parsed.error);
    return json(await deleteStaff(access, parsed.data));
  } catch (e) {
    return errorResponse(e);
  }
}
