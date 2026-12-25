"use client";
import { useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/motion/gsap";
import { cn } from "@/lib/utils";

export interface SlipData {
  status: "accepted" | "duplicate";
  userId: string;
  phoneNumber: string;
  referral: string;
  inputBy: string;
  at: string; // waktu terformat di zona perangkat
}

/**
 * The signature moment: a register slip that receives a stamp.
 * GSAP timeline — slip settles, DrawSVG draws the stamp frame, the stamp presses.
 * Under reduced motion everything is shown immediately.
 */
export function ReceiptSlip({ data, slipKey }: { data: SlipData; slipKey: string }) {
  const scope = useRef<HTMLDivElement>(null);
  const ok = data.status === "accepted";

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
      tl.from("[data-slip]", { y: 14, autoAlpha: 0, duration: 0.45 })
        .from("[data-slip-row]", { autoAlpha: 0, x: -8, duration: 0.35, stagger: 0.04 }, "<0.1")
        .from("[data-stamp-frame]", { drawSVG: "0%", duration: 0.4, ease: "power2.inOut" }, "-=0.15")
        .from("[data-stamp-ink]", { autoAlpha: 0, scale: 1.4, duration: 0.28, transformOrigin: "50% 50%" }, "-=0.12");
    },
    { scope, dependencies: [slipKey], revertOnUpdate: true },
  );

  const rows: [string, string][] = [
    ["UserID", data.userId],
    ["Nomor HP", data.phoneNumber],
    ["Referral", data.referral],
    ["Diinput oleh", data.inputBy],
    ["Waktu", data.at],
  ];

  return (
    <div ref={scope} aria-live="polite">
      <div
        data-slip
        className="relative overflow-hidden rounded-lg border border-border bg-surface bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_35px,var(--garis)_35px,var(--garis)_36px)] pl-14"
      >
        <span aria-hidden className="absolute inset-y-0 left-9 w-px bg-marker" />
        <dl className="grid gap-0 py-3 pr-5">
          {rows.map(([k, v]) => (
            <div key={k} data-slip-row className="grid h-9 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="truncate font-semibold tnum">{v}</dd>
            </div>
          ))}
        </dl>
        <div
          className={cn("pointer-events-none absolute right-4 bottom-4 sm:right-6 sm:bottom-6", ok ? "text-success" : "text-danger")}
          style={{ transform: "rotate(-8deg)" }}
        >
          <svg width="196" height="64" viewBox="0 0 196 64" aria-hidden="true" className="overflow-visible">
            <rect data-stamp-frame x="3" y="3" width="190" height="58" rx="8" fill="none" stroke="currentColor" strokeWidth="3" />
            <rect x="9" y="9" width="178" height="46" rx="5" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6" />
          </svg>
          <span
            data-stamp-ink
            className="absolute inset-0 grid place-items-center text-center text-[15px] font-extrabold tracking-[0.14em]"
          >
            {ok ? "TERCATAT" : "SUDAH TERDAFTAR"}
          </span>
        </div>
      </div>
      <p className={cn("mt-3 text-sm font-semibold", ok ? "text-success" : "text-danger")} role="status">
        {ok ? "Data berhasil disimpan." : "Data sudah terdaftar."}
      </p>
    </div>
  );
}
