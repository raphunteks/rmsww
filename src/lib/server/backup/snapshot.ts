import "server-only";
import { getRedis, rk } from "@/lib/redis/client";
import {
  getAllUsers,
  getAttemptsByIds,
  getReferralsByIds,
  parseJson,
  type AuditRecord,
} from "@/lib/redis/store";
import { snapshotSchema, type Snapshot } from "./format";

/**
 * Reads the whole RMS database into one snapshot using batched reads (MGET of 200 keys),
 * so a backup costs roughly (records / 200) commands, not one command per key.
 * Index keys (pairs, username/email, sorted sets) are not copied: restore rebuilds them.
 * Sessions, reset tokens, rate-limit counters and locks are deliberately left out.
 */
export async function readSnapshot(): Promise<Snapshot> {
  const redis = getRedis();
  const [users, refIds, attemptIds, auditIds, settingsRaw] = await Promise.all([
    getAllUsers(),
    redis.zrange<string[]>(rk("refs:all"), 0, -1),
    redis.zrange<string[]>(rk("attempts:all"), 0, -1),
    redis.zrange<string[]>(rk("audit:ids"), 0, -1),
    redis.hgetall<Record<string, unknown>>(rk("settings")),
  ]);
  const [referrals, attempts, audit] = await Promise.all([
    getReferralsByIds(refIds.map(String)),
    getAttemptsByIds(attemptIds.map(String)),
    getAuditByIds(auditIds.map(String)),
  ]);
  const settings: Record<string, string> = {};
  for (const [k, v] of Object.entries(settingsRaw ?? {})) settings[k] = typeof v === "string" ? v : JSON.stringify(v);

  const snapshot = {
    format: "rms-backup" as const,
    version: 1 as const,
    createdAt: new Date().toISOString(),
    app: "RMS Referral Management System",
    counts: { users: users.length, referrals: referrals.length, attempts: attempts.length, audit: audit.length },
    users,
    referrals,
    attempts,
    audit,
    settings,
  };
  // Validate what we are about to ship, so a restore of this file can never fail on schema.
  return snapshotSchema.parse(snapshot);
}

async function getAuditByIds(ids: string[]): Promise<AuditRecord[]> {
  const redis = getRedis();
  const out: AuditRecord[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const slice = ids.slice(i, i + 200);
    const raw = await redis.mget<unknown[]>(...slice.map((id) => rk(`audit:${id}`)));
    for (const r of raw) {
      const rec = parseJson<AuditRecord>(r);
      if (rec) out.push(rec);
    }
  }
  return out;
}
