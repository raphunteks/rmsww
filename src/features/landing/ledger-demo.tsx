"use client";
import { memo, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

type Status = "accepted" | "duplicate" | "invalid";
interface Entry {
  userId: string;
  phone: string;
  referral: string;
  status: Status;
  note: string;
}

/** Contoh data fiktif untuk demo. Baris ke-3 menunjukkan normalisasi: huruf kecil + spasi tetap terdeteksi kembar. */
const SCRIPT: Entry[] = [
  { userId: "USER0417", phone: "081355902114", referral: "MKS-ANDI", status: "accepted", note: "Tercatat" },
  { userId: "USER0418", phone: "081355902114", referral: "MKS-ANDI", status: "accepted", note: "HP sama boleh" },
  { userId: " user0417", phone: "085240117783", referral: "mks-andi ", status: "duplicate", note: "Sudah terdaftar" },
  { userId: "USER0533", phone: "0811-40", referral: "GWA-RINI", status: "invalid", note: "HP tidak valid" },
];

const STAMP: Record<Status, { text: string; cls: string }> = {
  accepted: { text: "TERCATAT", cls: "border-success text-success" },
  duplicate: { text: "SUDAH TERDAFTAR", cls: "border-danger text-danger" },
  invalid: { text: "PERIKSA", cls: "border-border-strong text-muted" },
};

const spring = { type: "spring", stiffness: 110, damping: 20 } as const;

function useLoop(reduced: boolean) {
  const [shown, setShown] = useState(reduced ? SCRIPT.length : 0);
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<void>((r) => timers.push(setTimeout(r, ms)));
    (async () => {
      while (!cancelled) {
        for (let i = 0; i < SCRIPT.length && !cancelled; i++) {
          const e = SCRIPT[i]!;
          const line = `${e.userId},${e.phone},${e.referral}`;
          for (let c = 1; c <= line.length && !cancelled; c++) {
            setTyped(line.slice(0, c));
            await wait(34);
          }
          await wait(380);
          if (cancelled) return;
          setTyped("");
          setShown(i + 1);
          await wait(1500);
        }
        await wait(2200);
        if (cancelled) return;
        setShown(0);
        await wait(500);
      }
    })();
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [reduced]);
  return { shown, typed };
}

/** Demo hidup panel input: data diketik, diperiksa, lalu dicap. Murni ilustrasi, tanpa jaringan. */
export const LedgerDemo = memo(function LedgerDemo() {
  const reduced = Boolean(useReducedMotion());
  const { shown, typed } = useLoop(reduced);
  const rows = SCRIPT.slice(0, shown);

  return (
    <figure
      aria-label="Ilustrasi panel input RMS: data yang kembar ditolak, data baru tercatat"
      className="relative w-full rounded-2xl border border-border bg-surface shadow-[0_30px_60px_-30px_rgba(22,32,44,0.35)] dark:shadow-[0_30px_60px_-30px_rgba(0,0,0,0.7)]"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <span aria-hidden className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-success" />
          </span>
          <p className="text-sm font-semibold">Input massal</p>
        </div>
        <p className="text-xs text-muted tnum">{shown}/{SCRIPT.length} baris</p>
      </div>

      <div className="px-5 pt-4" aria-hidden>
        <div className="flex h-11 items-center rounded-md border border-border-strong bg-surface-2 px-3 font-mono text-[13px] text-foreground">
          <span className="truncate">{typed || <span className="text-muted">UserID,Nomor HP,Referral</span>}</span>
          <span className="ml-0.5 inline-block h-4 w-px animate-pulse bg-primary motion-reduce:animate-none" />
        </div>
      </div>

      <ol className="grid gap-2 p-5" aria-hidden>
        <AnimatePresence initial={false}>
          {rows.map((r, i) => (
            <motion.li
              key={`${i}-${r.userId}`}
              layout
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={spring}
              className={cn(
                "relative grid grid-cols-[1.1fr_1.2fr_1fr] items-center gap-3 overflow-hidden rounded-lg border px-3.5 py-3 text-[13px]",
                r.status === "accepted" && "border-border bg-surface",
                r.status === "duplicate" && "border-danger/30 bg-danger-soft",
                r.status === "invalid" && "border-dashed border-border-strong bg-surface-2",
              )}
            >
              <span className="truncate font-semibold">{r.userId.trim()}</span>
              <span className="truncate text-muted tnum">
                {r.phone.startsWith("0") ? (
                  <>
                    <span className="rounded-sm bg-marker-soft px-0.5 font-semibold text-foreground">0</span>
                    {r.phone.slice(1)}
                  </>
                ) : (
                  r.phone
                )}
              </span>
              <span className="truncate">{r.referral.trim()}</span>
              <motion.span
                initial={reduced ? false : { opacity: 0, scale: 1.5, rotate: -10 }}
                animate={{ opacity: 1, scale: 1, rotate: -7 }}
                transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.15 }}
                className={cn(
                  "pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-sm border-2 bg-surface/85 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide",
                  STAMP[r.status].cls,
                )}
              >
                {STAMP[r.status].text}
              </motion.span>
            </motion.li>
          ))}
        </AnimatePresence>
        {rows.length === 0 && <li className="h-[52px] rounded-lg border border-dashed border-border" />}
      </ol>

      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-5 py-3 text-xs text-muted">
        <span>Pasangan UserID + Referral dicek setelah dirapikan (spasi & huruf besar)</span>
      </figcaption>
    </figure>
  );
});
