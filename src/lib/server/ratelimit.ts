import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "@/lib/redis/client";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

const limiters = new Map<string, Ratelimit>();

/**
 * Distributed sliding-window rate limiter backed by Upstash Redis.
 * Used for auth endpoints (sign-in, reset, password change) and submissions.
 */
export async function limit(identifier: string, max = 10, windowSeconds = 60) {
  const k = `${env.redisPrefix}:${max}/${windowSeconds}`;
  let limiter = limiters.get(k);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: getRedis(),
      limiter: Ratelimit.slidingWindow(max, `${windowSeconds} s`),
      prefix: `${env.redisPrefix}rl:${max}/${windowSeconds}`,
    });
    limiters.set(k, limiter);
  }
  const { success } = await limiter.limit(identifier);
  if (!success) throw new AppError("RATE_LIMIT_EXCEEDED");
}
