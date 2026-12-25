import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

let limiter: Ratelimit | null | undefined;

/**
 * Optional edge-of-app limiter (Upstash). The authoritative submission limit lives
 * in PostgreSQL; this only adds protection for unauthenticated endpoints such as
 * sign-in and password-reset requests. A no-op when Upstash is not configured.
 */
export async function limit(identifier: string) {
  if (limiter === undefined) {
    const cfg = env.upstash;
    limiter = cfg
      ? new Ratelimit({ redis: new Redis({ url: cfg.url, token: cfg.token }), limiter: Ratelimit.slidingWindow(10, "1 m"), prefix: "rms" })
      : null;
  }
  if (!limiter) return;
  const { success } = await limiter.limit(identifier);
  if (!success) throw new AppError("RATE_LIMIT_EXCEEDED");
}
