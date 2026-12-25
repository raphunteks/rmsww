import "server-only";
import { Redis } from "@upstash/redis";
import { env } from "@/lib/env";

let cached: { url: string; token: string; client: Redis } | null = null;

export function getRedis(): Redis {
  const url = env.redisUrl;
  const token = env.redisToken;
  if (!cached || cached.url !== url || cached.token !== token) {
    cached = { url, token, client: new Redis({ url, token }) };
  }
  return cached.client;
}

/** Namespaced Redis key. Uses RMS_REDIS_PREFIX (default "rms:") for test isolation. */
export function rk(key: string): string {
  return `${env.redisPrefix}${key}`;
}
