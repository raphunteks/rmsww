import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "@/types/database.types";

/**
 * Privileged client (secret key). Use ONLY for Auth admin operations
 * (create user, ban/unban, recovery email). Never for data reads.
 */
export function createAdminClient() {
  return createClient<Database>(env.supabaseUrl, env.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
