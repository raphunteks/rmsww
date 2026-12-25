import { ZodError } from "zod";
import { AppError, toAppError, type ErrorCode } from "@/lib/errors";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; detail?: string; message: string };

export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    // Next.js redirect/notFound control-flow errors must propagate.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest: unknown }).digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_")) throw e;
    const err = e instanceof ZodError ? new AppError("INVALID_INPUT") : toAppError(e);
    if (err.code === "INTERNAL_SERVER_ERROR") console.error("[rms] action failed", e instanceof Error ? e.name : typeof e);
    return { ok: false, code: err.code, detail: err.detail, message: err.userMessage };
  }
}
