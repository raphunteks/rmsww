"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { fromDbError } from "@/lib/errors";

const schema = z.object({
  timezone: z.string().min(1).max(64),
  page_size: z.coerce.number().int(),
  bulk_limit: z.coerce.number().int(),
  submit_rate_per_minute: z.coerce.number().int(),
});

export async function saveSettingsAction(input: unknown) {
  return run(async () => {
    const { supabase } = await authorize("superadmin");
    const v = schema.parse(input);
    for (const [key, value] of Object.entries(v)) {
      const { error } = await supabase.rpc("admin_update_setting", { p_key: key, p_value: value as never });
      if (error) throw fromDbError(error);
    }
    revalidatePath("/", "layout");
  });
}
