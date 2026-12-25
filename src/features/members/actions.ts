"use server";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { run, type ActionResult } from "@/lib/server/action-result";
import { adminBulkRestore, adminBulkSoftDelete, type BulkMemberResult } from "@/lib/server/referrals";
import { memberBulkIdsSchema } from "./bulk-schema";

function revalidateAfterBulk() {
  revalidatePath("/admin/members");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/performance");
  revalidatePath("/staff/members");
  revalidatePath("/staff/dashboard");
}

/** Soft-deletes many member rows at once (Superadmin only). Pairs stay reserved; audited per record. */
export async function bulkDeleteMembersAction(ids: string[]): Promise<ActionResult<BulkMemberResult>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const res = await adminBulkSoftDelete(access, memberBulkIdsSchema.parse(ids));
    if (res.affected > 0) revalidateAfterBulk();
    return res;
  });
}

/** Restores many soft-deleted member rows at once (Superadmin only). */
export async function bulkRestoreMembersAction(ids: string[]): Promise<ActionResult<BulkMemberResult>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const res = await adminBulkRestore(access, memberBulkIdsSchema.parse(ids));
    if (res.affected > 0) revalidateAfterBulk();
    return res;
  });
}
