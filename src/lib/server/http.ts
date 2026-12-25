import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { AppError, toAppError } from "@/lib/errors";
import { env } from "@/lib/env";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: PRIVATE_HEADERS });
}

export function errorResponse(e: unknown) {
  const err = e instanceof ZodError ? new AppError("INVALID_INPUT") : toAppError(e);
  if (err.code === "INTERNAL_SERVER_ERROR") {
    // Log without payloads (no phone numbers or secrets).
    console.error("[rms] internal error", e instanceof Error ? e.name : typeof e);
  }
  return json({ error: { code: err.code, message: err.userMessage, ...(err.detail ? { detail: err.detail } : {}) } }, err.status);
}

/** CSRF defence for cookie-authenticated mutations from API clients. */
export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser client (no ambient cookies via CORS)
  const allowed = new Set([new URL(env.appUrl).origin, req.nextUrl.origin]);
  if (!allowed.has(origin)) throw new AppError("FORBIDDEN");
}

export async function readJson(req: NextRequest, maxBytes = 600_000): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new AppError("INVALID_INPUT", "PAYLOAD_TOO_LARGE");
  const text = await req.text();
  if (text.length > maxBytes) throw new AppError("INVALID_INPUT", "PAYLOAD_TOO_LARGE");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("INVALID_INPUT");
  }
}

export const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
