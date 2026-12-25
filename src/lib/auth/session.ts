import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";

export type Role = "superadmin" | "staff";

export interface Access {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
}

export const homeFor = (role: Role) => (role === "superadmin" ? "/admin/dashboard" : "/staff/dashboard");

/** Request-scoped Supabase client (deduplicated within one render). */
export const getSupabase = cache(async () => createClient());

/**
 * Verifies the JWT (getClaims validates the signature) and loads the caller's
 * role and active flag from the database. Never trusts editable metadata.
 */
export const getAccess = cache(async (): Promise<Access | null> => {
  const supabase = await getSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await supabase.rpc("get_my_access");
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return null;
  return { userId: row.id, email: row.email, fullName: row.full_name, role: row.role, isActive: row.is_active };
});

/** Page guard: redirects instead of throwing. */
export async function requirePage(role?: Role): Promise<{ access: Access; supabase: ServerSupabase }> {
  const access = await getAccess();
  if (!access) redirect("/login");
  if (!access.isActive) redirect("/auth/inactive");
  if (role && access.role !== role) redirect(homeFor(access.role));
  return { access, supabase: await getSupabase() };
}

/** Action/API guard: throws AppError (401/403). */
export async function authorize(role?: Role): Promise<{ access: Access; supabase: ServerSupabase }> {
  const supabase = await getSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) throw new AppError("UNAUTHENTICATED");
  const { data, error } = await supabase.rpc("get_my_access");
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) throw new AppError("FORBIDDEN");
  if (!row.is_active) throw new AppError("ACCOUNT_INACTIVE");
  if (role && row.role !== role) throw new AppError("FORBIDDEN");
  return {
    access: { userId: row.id, email: row.email, fullName: row.full_name, role: row.role, isActive: row.is_active },
    supabase,
  };
}
