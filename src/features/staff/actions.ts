"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run, type ActionResult } from "@/lib/server/action-result";
import { AppError } from "@/lib/errors";
import {
  createStaff,
  createStaffSchema,
  deleteStaff,
  deleteStaffSchema,
  sendPasswordReset,
  setStaffActive,
  setStaffActiveSchema,
  setStaffPassword,
  staffInputError,
  updateStaff,
  updateStaffSchema,
} from "@/lib/server/staff";

function parseId(id: unknown): string {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) throw new AppError("NOT_FOUND");
  return parsed.data;
}

export async function createStaffAction(input: {
  fullName: string;
  username: string;
  email?: string;
  password: string;
}): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const parsed = createStaffSchema.safeParse(input);
    if (!parsed.success) throw staffInputError(parsed.error);
    const id = await createStaff(access, parsed.data);
    revalidatePath("/admin/staff");
    return { id };
  });
}

export async function updateStaffAction(
  id: string,
  input: { fullName: string; username: string; email?: string; role: "superadmin" | "staff"; isActive: boolean },
): Promise<ActionResult<undefined>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const staffId = parseId(id);
    const parsed = updateStaffSchema.safeParse(input);
    if (!parsed.success) throw staffInputError(parsed.error);
    await updateStaff(access, staffId, parsed.data);
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${staffId}`);
    return undefined;
  });
}

/** Quick Aktifkan/Nonaktifkan: changes ONLY the status (other fields are never overwritten). */
export async function setStaffActiveAction(id: string, isActive: boolean): Promise<ActionResult<undefined>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const staffId = parseId(id);
    const parsed = setStaffActiveSchema.safeParse({ isActive });
    if (!parsed.success) throw new AppError("INVALID_INPUT");
    await setStaffActive(access, staffId, parsed.data.isActive);
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${staffId}`);
    return undefined;
  });
}

export async function setStaffPasswordAction(id: string, password: string): Promise<ActionResult<undefined>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const staffId = parseId(id);
    if (typeof password !== "string") throw new AppError("INVALID_INPUT", "PASSWORD_WEAK");
    await setStaffPassword(access, staffId, password);
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${staffId}`);
    return undefined;
  });
}

export async function resetStaffPasswordAction(id: string): Promise<ActionResult<{ resetUrl: string }>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const result = await sendPasswordReset(access, parseId(id));
    revalidatePath("/admin/staff");
    return result;
  });
}

export async function deleteStaffAction(input: {
  ids: string[];
  transferTo: string;
}): Promise<ActionResult<{ deleted: number; transferred: number }>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const parsed = deleteStaffSchema.safeParse(input);
    if (!parsed.success) throw staffInputError(parsed.error);
    const result = await deleteStaff(access, parsed.data);
    revalidatePath("/admin/staff");
    revalidatePath("/admin/members");
    revalidatePath("/admin/performance");
    return result;
  });
}
