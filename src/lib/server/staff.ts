import "server-only";
import { z } from "zod";
import type { ServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, fromDbError } from "@/lib/errors";
import { env } from "@/lib/env";

export const passwordSchema = z
  .string()
  .min(10)
  .max(72)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v));

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  password: passwordSchema,
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(["superadmin", "staff"]),
  isActive: z.boolean(),
});

export interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  role: "superadmin" | "staff";
  isActive: boolean;
  createdAt: string;
}

async function logEvent(supabase: ServerSupabase, action: string, entityId: string | null, metadata: Record<string, unknown> = {}) {
  const { error } = await supabase.rpc("admin_log_event", {
    p_action: action,
    p_entity_type: "profile",
    p_entity_id: entityId as string,
    p_metadata: metadata as never,
  });
  if (error) throw fromDbError(error);
}

export async function listStaff(supabase: ServerSupabase): Promise<StaffRow[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .order("is_active", { ascending: false })
    .order("full_name");
  if (error) throw fromDbError(error);
  return (data ?? []).map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    role: p.role,
    isActive: p.is_active,
    createdAt: p.created_at,
  }));
}

export async function getStaff(supabase: ServerSupabase, id: string): Promise<StaffRow | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data
    ? { id: data.id, email: data.email, fullName: data.full_name, role: data.role, isActive: data.is_active, createdAt: data.created_at }
    : null;
}

/**
 * Creates a staff login. Auth and the database are separate services, so intent and
 * outcome are both audited; a failure after the Auth user exists is recorded for
 * reconciliation (the profile row is created by the auth.users trigger).
 */
export async function createStaff(supabase: ServerSupabase, input: z.infer<typeof createStaffSchema>) {
  await logEvent(supabase, "staff.create_requested", null, { emailDomain: input.email.split("@")[1] });
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName },
  });
  if (error || !data.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    await logEvent(supabase, "staff.create_failed", null, { reason: taken ? "EMAIL_TAKEN" : "AUTH_ERROR" });
    throw new AppError("INVALID_INPUT", taken ? "EMAIL_TAKEN" : undefined);
  }
  const id = data.user.id;
  const { error: upErr } = await supabase.rpc("admin_update_profile", {
    p_id: id,
    p_full_name: input.fullName,
    p_role: "staff",
    p_is_active: true,
  });
  if (upErr) {
    await logEvent(supabase, "staff.create_failed", id, { reason: "PROFILE_SYNC_FAILED", reconcile: true });
    throw fromDbError(upErr);
  }
  await logEvent(supabase, "staff.created", id);
  return id;
}

export async function updateStaff(supabase: ServerSupabase, id: string, input: z.infer<typeof updateStaffSchema>) {
  const before = await getStaff(supabase, id);
  if (!before) throw new AppError("NOT_FOUND");
  const { error } = await supabase.rpc("admin_update_profile", {
    p_id: id,
    p_full_name: input.fullName,
    p_role: input.role,
    p_is_active: input.isActive,
  });
  if (error) throw fromDbError(error);

  // RLS already blocks an inactive account immediately; additionally block new
  // sign-ins / token refresh at the Auth layer.
  if (before.isActive !== input.isActive) {
    try {
      const admin = createAdminClient();
      const { error: banErr } = await admin.auth.admin.updateUserById(id, {
        ban_duration: input.isActive ? "none" : "876000h",
      });
      if (banErr) throw banErr;
      await logEvent(supabase, "staff.auth_ban_synced", id, { active: input.isActive });
    } catch {
      await logEvent(supabase, "staff.auth_ban_failed", id, { active: input.isActive, reconcile: true });
    }
  }
}

export async function sendPasswordReset(supabase: ServerSupabase, id: string) {
  const staff = await getStaff(supabase, id);
  if (!staff) throw new AppError("NOT_FOUND");
  await logEvent(supabase, "staff.password_reset_requested", id);
  const admin = createAdminClient();
  const { error } = await admin.auth.resetPasswordForEmail(staff.email, {
    redirectTo: `${env.appUrl}/auth/confirm?next=/reset-password/update`,
  });
  if (error) {
    await logEvent(supabase, "staff.password_reset_failed", id);
    throw new AppError("INTERNAL_SERVER_ERROR");
  }
  await logEvent(supabase, "staff.password_reset_sent", id);
}
