"use client";
import * as React from "react";
import { useTheme } from "next-themes";
import { Coffee, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/** Dua tema: Terang (bawaan) dan Krem terang. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  // true di client, false saat SSR: mencegah hydration mismatch tanpa setState di effect.
  const mounted = React.useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const cream = mounted && theme === "cream";
  return (
    <button
      type="button"
      aria-label={cream ? "Gunakan tema terang" : "Gunakan tema krem"}
      title={cream ? "Tema terang" : "Tema krem"}
      onClick={() => setTheme(cream ? "light" : "cream")}
      className={cn(
        "grid size-11 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground active:scale-[0.97]",
        className,
      )}
    >
      {cream ? <Sun className="size-[18px]" /> : <Coffee className="size-[18px]" />}
    </button>
  );
}
