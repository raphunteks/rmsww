"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { AppError, fromDbError } from "@/lib/errors";
import { passwordSchema } from "@/lib/server/staff";

export async function updateNameAction(fullName: unknown) {
  return run(async () => {
    const { supabase } = await authorize();
    const name = z.string().trim().min(1).max(120).parse(fullName);
    const { error } = await supabase.rpc("update_own_profile", { p_full_name: name });
    if (error) throw fromDbError(error);
    revalidatePath("/", "layout");
  });
}

export async function changePasswordAction(input: unknown) {
  return run(async () => {
    const { access, supabase } = await authorize();
    const v = z.object({ current: z.string().min(1).max(200), next: z.string(), confirm: z.string() }).parse(input);
    if (!passwordSchema.safeParse(v.next).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
    if (v.next !== v.confirm) throw new AppError("INVALID_INPUT");
    // Re-verify the current password before changing it.
    const { error: verifyErr } = await supabase.auth.signInWithPassword({ email: access.email, password: v.current });
    if (verifyErr) throw new AppError("FORBIDDEN");
    const { error } = await supabase.auth.updateUser({ password: v.next });
    if (error) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
  });
}
