import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { backupConfig } from "@/lib/server/backup/config";
import { BackupFileError, decodeSnapshot } from "@/lib/server/backup/format";
import { sendBackup } from "@/lib/server/backup/monitor";
import { restoreSnapshot, type RestoreMode } from "@/lib/server/backup/restore";
import { MAX_BACKUP_UPLOAD_BYTES, REPLACE_CONFIRM_TEXT } from "@/features/backup/constants";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_UPLOAD = MAX_BACKUP_UPLOAD_BYTES;

/**
 * Restores an uploaded .rmsdb file. Default mode "merge" only adds missing records and never
 * overwrites existing data. "replace" must be asked for explicitly with the confirmation text,
 * and first emails a safety backup of the current data when email is configured.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { access } = await authorize("superadmin");
    await limit(`backup-restore:${access.userId}`, 5, 60);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX_UPLOAD + 64 * 1024) throw new AppError("INVALID_INPUT", "BACKUP_FILE_TOO_BIG");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError("INVALID_INPUT", "BACKUP_FILE_MISSING");
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("INVALID_INPUT", "BACKUP_FILE_MISSING");
    if (file.size > MAX_UPLOAD) throw new AppError("INVALID_INPUT", "BACKUP_FILE_TOO_BIG");
    const mode: RestoreMode = form.get("mode") === "replace" ? "replace" : "merge";
    if (mode === "replace" && String(form.get("confirm") ?? "").trim().toUpperCase() !== REPLACE_CONFIRM_TEXT) {
      throw new AppError("INVALID_INPUT", "RESTORE_CONFIRM");
    }

    let snap;
    try {
      snap = decodeSnapshot(Buffer.from(await file.arrayBuffer()), backupConfig.encryptionKey);
    } catch (e) {
      if (e instanceof BackupFileError) throw new AppError("INVALID_INPUT", `BACKUP_${e.reason}`);
      throw e;
    }

    let safetySent = false;
    if (mode === "replace" && backupConfig.mailReady) {
      try {
        await sendBackup({ reason: "pre_restore", actorId: access.userId, note: "Data ini adalah kondisi sebelum seluruh data diganti dari file backup." });
        safetySent = true;
      } catch {
        throw new AppError("INVALID_INPUT", "RESTORE_SAFETY_FAILED");
      }
    }

    const summary = await restoreSnapshot(access, snap, mode);
    return json({ ok: true, summary, safetySent });
  } catch (e) {
    return errorResponse(e);
  }
}
