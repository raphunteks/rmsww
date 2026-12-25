import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Memuat">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-[106px] w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
