"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { bulkSubmitSchema, memberRowSchema, singleSubmitSchema } from "@/lib/validation/referral";
import {
  adminRestore, adminSoftDelete, adminTransfer, adminUpdateMember, submitBulk, submitSingle,
} from "@/lib/server/referrals";

function revalidateMemberViews(role: "superadmin" | "staff") {
  const base = role === "superadmin" ? "/admin" : "/staff";
  revalidatePath(`${base}/members`);
  revalidatePath(`${base}/dashboard`);
  revalidatePath(`${base}/performance`);
  if (role === "staff") revalidatePath("/admin/members");
}

export async function submitSingleAction(input: unknown) {
  return run(async () => {
    const { access, supabase } = await authorize();
    const v = singleSubmitSchema.parse(input);
    const res = await submitSingle(supabase, v);
    if (res.summary.accepted > 0) revalidateMemberViews(access.role);
    return res;
  });
}

export async function submitBulkAction(input: unknown) {
  return run(async () => {
    const { access, supabase } = await authorize();
    const v = bulkSubmitSchema.parse(input);
    const res = await submitBulk(supabase, v.rows, v.idempotencyKey);
    if (res.summary.accepted > 0) revalidateMemberViews(access.role);
    return res;
  });
}

const id = z.uuid();

export async function adminUpdateMemberAction(memberId: string, input: unknown) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await adminUpdateMember(supabase, id.parse(memberId), memberRowSchema.parse(input));
    revalidatePath("/admin/members");
  });
}

export async function adminDeleteMemberAction(memberId: string) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await adminSoftDelete(supabase, id.parse(memberId));
    revalidatePath("/admin/members");
    revalidatePath("/admin/dashboard");
  });
}

export async function adminRestoreMemberAction(memberId: string) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await adminRestore(supabase, id.parse(memberId));
    revalidatePath("/admin/members");
    revalidatePath("/admin/dashboard");
  });
}

export async function adminTransferMemberAction(memberId: string, newOwnerId: string) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await adminTransfer(supabase, id.parse(memberId), id.parse(newOwnerId));
    revalidatePath("/admin/members");
  });
}
