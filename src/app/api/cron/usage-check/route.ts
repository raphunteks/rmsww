import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { json } from "@/lib/server/http";
import { backupConfig } from "@/lib/server/backup/config";
import { runUsageCheck } from "@/lib/server/backup/monitor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = backupConfig.cronSecret;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Called by Vercel Cron (vercel.json) with "Authorization: Bearer <CRON_SECRET>".
 * Any external scheduler can call it the same way for more frequent checks.
 */
export async function GET(req: NextRequest) {
  if (!backupConfig.cronSecret) return json({ error: { code: "NOT_CONFIGURED", message: "CRON_SECRET belum diisi." } }, 503);
  if (!authorized(req)) return json({ error: { code: "UNAUTHENTICATED", message: "Tidak diizinkan." } }, 401);
  try {
    const result = await runUsageCheck("cron");
    return json({ ok: true, ...result });
  } catch (e) {
    console.error("[rms] cron usage check failed", e instanceof Error ? e.name : typeof e);
    return json({ ok: false, error: { code: "INTERNAL_SERVER_ERROR" } }, 500);
  }
}
