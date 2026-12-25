"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { TrendPoint } from "@/lib/server/stats";

/** Recharts is loaded only on the client, after the page shell has painted. */
const TrendChart = dynamic(() => import("./trend-chart"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});

export function LazyTrendChart({ data }: { data: TrendPoint[] }) {
  return <TrendChart data={data} />;
}
