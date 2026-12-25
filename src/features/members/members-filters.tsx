"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

export function MembersFilters({ owners }: { owners?: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const first = useRef(true);

  const apply = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("cursor");
    next.delete("stack");
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  // Debounced search; the router transition cancels stale navigations.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => apply({ q: q.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const hasFilters = ["q", "status", "from", "to", "owner"].some((k) => params.get(k));

  return (
    <div className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <div className="grid min-w-[14rem] flex-1 gap-1.5">
        <Label htmlFor="q">Cari</Label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Awalan UserID, Referral, atau Nomor HP" className="pl-9" maxLength={128} />
        </div>
      </div>
      <div className="grid w-40 gap-1.5">
        <Label htmlFor="status">Status</Label>
        <NativeSelect id="status" value={params.get("status") ?? "active"} onChange={(e) => apply({ status: e.target.value === "active" ? null : e.target.value })}>
          <option value="active">Aktif</option>
          <option value="deleted">Dihapus</option>
          <option value="all">Semua</option>
        </NativeSelect>
      </div>
      {owners && (
        <div className="grid w-52 gap-1.5">
          <Label htmlFor="owner">Pemilik</Label>
          <NativeSelect id="owner" value={params.get("owner") ?? ""} onChange={(e) => apply({ owner: e.target.value || null })}>
            <option value="">Semua staff</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="grid w-40 gap-1.5">
        <Label htmlFor="from">Dari tanggal</Label>
        <Input id="from" type="date" value={params.get("from") ?? ""} onChange={(e) => apply({ from: e.target.value || null })} />
      </div>
      <div className="grid w-40 gap-1.5">
        <Label htmlFor="to">Sampai tanggal</Label>
        <Input id="to" type="date" value={params.get("to") ?? ""} onChange={(e) => apply({ to: e.target.value || null })} />
      </div>
      {hasFilters && (
        <Button
          variant="ghost"
          onClick={() => {
            setQ("");
            startTransition(() => router.replace(pathname, { scroll: false }));
          }}
        >
          <X /> Hapus filter
        </Button>
      )}
    </div>
  );
}
