"use server";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { run, type ActionResult } from "@/lib/server/action-result";
import { limit } from "@/lib/server/ratelimit";
import { backupConfig } from "@/lib/server/backup/config";
import { runUsageCheck, sendBackup } from "@/lib/server/backup/monitor";
import { getUsage } from "@/lib/server/backup/usage";

/** Emails a full backup now (Superadmin only). */
export async function sendBackupNowAction(): Promise<ActionResult<{ recipients: number; file: string; sentAt: string }>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    await limit(`backup-send:${access.userId}`, 10, 600);
    if (!backupConfig.mailReady) throw new AppError("INVALID_INPUT", "MAIL_NOT_CONFIGURED");
    const usage = await getUsage();
    try {
      const res = await sendBackup({ reason: "manual", actorId: access.userId, metrics: usage.status === "ok" ? usage.metrics : undefined });
      revalidatePath("/admin/backup");
      return { recipients: res.recipients, file: res.file, sentAt: res.sentAt };
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw new AppError("INVALID_INPUT", "MAIL_SEND_FAILED");
    }
  });
}

/** Re-reads usage from Upstash and runs the same threshold check as the cron. */
export async function checkUsageNowAction(): Promise<ActionResult<{ sent: boolean; usage: string }>> {
  return run(async () => {
    const { access } = await authorize("superadmin");
    await limit(`backup-check:${access.userId}`, 6, 60);
    const res = await runUsageCheck("manual");
    revalidatePath("/admin/backup");
    return { sent: res.sent, usage: res.usage };
  });
}
