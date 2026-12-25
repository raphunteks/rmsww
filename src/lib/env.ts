import "server-only";
import { createHmac } from "node:crypto";

function firstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

function required(label: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing required environment variable ${label}`);
  return value;
}

export const env = {
  get redisUrl() {
    return required("KV_REST_API_URL (or UPSTASH_REDIS_REST_URL)", firstEnv("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"));
  },
  get redisToken() {
    return required("KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_TOKEN)", firstEnv("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"));
  },
  get sessionSecret() {
    const explicit = firstEnv("SESSION_SECRET");
    if (explicit) return explicit;
    return createHmac("sha256", this.redisToken).update("rms:session-secret:v1").digest("hex");
  },
  get appUrl() {
    const explicit = firstEnv("NEXT_PUBLIC_APP_URL");
    if (explicit) return explicit.replace(/\/$/, "");
    const vercel = firstEnv("VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL");
    if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
    return "http://localhost:3000";
  },
  get redisPrefix() {
    return firstEnv("RMS_REDIS_PREFIX") ?? "rms:";
  },
};
