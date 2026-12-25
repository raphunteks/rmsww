"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize, createSession } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { AppError } from "@/lib/errors";
import { changeOwnPassword, passwordSchema, updateOwnProfile } from "@/lib/server/staff";
import { limit } from "@/lib/server/ratelimit";

export async function updateNameAction(fullName: unknown) {
  return run(async () => {
    const { access } = await authorize();
    const name = z.string().trim().min(1).max(120).parse(fullName);
    await updateOwnProfile(access, name);
    revalidatePath("/", "layout");
  });
}

export async function changePasswordAction(input: unknown) {
  return run(async () => {
    const { access } = await authorize();
    await limit(`pwchange:${access.userId}`, 5, 15 * 60);
    const v = z.object({ current: z.string().min(1).max(200), next: z.string(), confirm: z.string() }).parse(input);
    if (!passwordSchema.safeParse(v.next).success) throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
    if (v.next !== v.confirm) throw new AppError("INVALID_INPUT");
    await changeOwnPassword(access, v.current, v.next);
    await createSession(access.userId);
  });
}
