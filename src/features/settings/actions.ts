"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { run } from "@/lib/server/action-result";
import { updateSetting } from "@/lib/server/stats";

const schema = z.object({
  timezone: z.string().min(1).max(64),
  page_size: z.coerce.number().int(),
  bulk_limit: z.coerce.number().int(),
  submit_rate_per_minute: z.coerce.number().int(),
});

export async function saveSettingsAction(input: unknown) {
  return run(async () => {
    const { access } = await authorize("superadmin");
    const v = schema.parse(input);
    for (const [key, value] of Object.entries(v)) {
      await updateSetting(access, key, value);
    }
    revalidatePath("/", "layout");
  });
}
