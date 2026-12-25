"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { AppError } from "@/lib/errors";
import { createStaff, createStaffSchema, sendPasswordReset, updateStaff, updateStaffSchema } from "@/lib/server/staff";

export async function createStaffAction(input: unknown) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    const parsed = createStaffSchema.safeParse(input);
    if (!parsed.success) {
      const pw = parsed.error.issues.some((i) => i.path[0] === "password");
      throw new AppError("INVALID_INPUT", pw ? "PASSWORD_WEAK" : undefined);
    }
    const id = await createStaff(supabase, parsed.data);
    revalidatePath("/admin/staff");
    return { id };
  });
}

export async function updateStaffAction(id: string, input: unknown) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await updateStaff(supabase, z.uuid().parse(id), updateStaffSchema.parse(input));
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${id}`);
  });
}

export async function resetStaffPasswordAction(id: string) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    await sendPasswordReset(supabase, z.uuid().parse(id));
  });
}
