import { addDays, dayStartUtc } from "@/lib/format";

export type MembersSearchParams = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const isDay = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const isUuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);

export function parseMemberFilters(sp: MembersSearchParams, tz: string) {
  const statusRaw = one(sp.status);
  const status = statusRaw === "deleted" || statusRaw === "all" ? statusRaw : "active";
  const from = isDay(one(sp.from));
  const to = isDay(one(sp.to));
  return {
    search: one(sp.q)?.slice(0, 128) || undefined,
    status: status as "active" | "deleted" | "all",
    ownerId: isUuid(one(sp.owner)),
    from: from ? dayStartUtc(from, tz) : undefined,
    to: to ? dayStartUtc(addDays(to, 1), tz) : undefined,
  };
}

