import "server-only";
import { getRedis, rk } from "@/lib/redis/client";
import { DELETED_ACCOUNT_LABEL, getUserById, getUsersMap, parseJson, type AuditRecord } from "@/lib/redis/store";
import type { Access } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import type { Json } from "@/types/json";

export interface AuditRow {
  id: number;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValues: Json | null;
  newValues: Json | null;
  metadata: Json;
  createdAt: string;
}

export async function listAudit(
  access: Access,
  f: { action?: string; entityType?: string; actorOrEntity?: string; before?: number; pageSize: number },
) {
  const actor = await getUserById(access.userId);
  if (!actor || !actor.isActive) throw new AppError("ACCOUNT_INACTIVE");
  if (actor.role !== "superadmin") throw new AppError("FORBIDDEN");

  const redis = getRedis();
  const maxScore: number | "+inf" | `(${number}` = f.before ? `(${f.before}` : "+inf";
  const allIds = await redis.zrange<string[]>(rk("audit:ids"), maxScore, "-inf", { byScore: true, rev: true });

  const matched: AuditRecord[] = [];
  // Plain prefix match (no LIKE semantics): "_" is a legitimate character in action names.
  const actionPrefix = f.action?.trim().slice(0, 64) || undefined;
  const actorOrEntity = f.actorOrEntity && /^[0-9a-f-]{36}$/i.test(f.actorOrEntity) ? f.actorOrEntity : undefined;

  for (let i = 0; i < allIds.length && matched.length < f.pageSize + 1; i += 100) {
    const chunk = allIds.slice(i, i + 100);
    const raw = await redis.mget<unknown[]>(...chunk.map((id) => rk(`audit:${id}`)));
    for (const item of raw) {
      const rec = parseJson<AuditRecord>(item);
      if (!rec) continue;
      if (actionPrefix && !rec.action.startsWith(actionPrefix)) continue;
      if (f.entityType && rec.entityType !== f.entityType) continue;
      if (actorOrEntity && rec.actorId !== actorOrEntity && rec.entityId !== actorOrEntity) continue;
      matched.push(rec);
      if (matched.length >= f.pageSize + 1) break;
    }
  }

  const hasMore = matched.length > f.pageSize;
  const page = hasMore ? matched.slice(0, f.pageSize) : matched;
  const users = await getUsersMap(page.map((r) => r.actorId ?? "").filter(Boolean));

  const rows: AuditRow[] = page.map((r) => ({
    id: r.id,
    actorId: r.actorId,
    actorName: r.actorId ? (users.get(r.actorId)?.fullName ?? DELETED_ACCOUNT_LABEL) : null,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    oldValues: r.oldValues,
    newValues: r.newValues,
    metadata: r.metadata,
    createdAt: r.createdAt,
  }));

  return { rows, nextBefore: hasMore ? page[page.length - 1]!.id : null };
}
