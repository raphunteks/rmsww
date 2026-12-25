import Link from "next/link";
import type { MemberRow } from "@/lib/server/referrals";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";

export function RecentRecords({ rows, tz, inputHref }: { rows: MemberRow[]; tz: string; inputHref: string }) {
  if (!rows.length)
    return (
      <EmptyState
        title="Belum ada data"
        action={
          <Button asChild size="sm">
            <Link href={inputHref}>Input data pertama</Link>
          </Button>
        }
      >
        Data yang Anda input akan tercatat di sini.
      </EmptyState>
    );
  return (
    <ol className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5">
          <span className="truncate font-semibold">{r.userId}</span>
          <span className="text-xs text-muted tnum">{formatDateTime(r.createdAt, tz)}</span>
          <span className="truncate text-sm text-muted">
            {r.referral} · <span className="tnum">{r.phoneNumber}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
