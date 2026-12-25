import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors";
import type { Json } from "@/types/database.types";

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
  supabase: ServerSupabase,
  f: { action?: string; entityType?: string; actorOrEntity?: string; before?: number; pageSize: number },
) {
  let q = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, old_values, new_values, metadata, created_at, actor:profiles!audit_logs_actor_id_fkey(full_name)")
    .order("id", { ascending: false })
    .limit(f.pageSize + 1);
  if (f.action) q = q.like("action", `${f.action.replace(/[%_\\]/g, "")}%`);
  if (f.entityType) q = q.eq("entity_type", f.entityType);
  if (f.actorOrEntity && /^[0-9a-f-]{36}$/i.test(f.actorOrEntity)) {
    q = q.or(`actor_id.eq.${f.actorOrEntity},entity_id.eq.${f.actorOrEntity}`);
  }
  if (f.before) q = q.lt("id", f.before);
  const { data, error } = await q;
  if (error) throw fromDbError(error);
  const rows: AuditRow[] = (data ?? []).map((r) => ({
    id: r.id,
    actorId: r.actor_id,
    actorName: (r.actor as { full_name: string } | null)?.full_name ?? null,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    oldValues: r.old_values,
    newValues: r.new_values,
    metadata: r.metadata,
    createdAt: r.created_at,
  }));
  const hasMore = rows.length > f.pageSize;
  const page = hasMore ? rows.slice(0, f.pageSize) : rows;
  return { rows: page, nextBefore: hasMore ? page[page.length - 1]!.id : null };
}
