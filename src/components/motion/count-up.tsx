"use client";
import { useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/motion/gsap";

const fmt = new Intl.NumberFormat("id-ID");

/**
 * Counts a figure up from 0 once, on first paint. The final value is rendered on the
 * server (no layout shift, correct without JS); GSAP only animates the text.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || prefersReducedMotion() || value === 0) return;
      const state = { n: 0 };
      gsap.to(state, {
        n: value,
        duration: Math.min(1.2, 0.5 + Math.log10(value + 1) * 0.2),
        ease: "expo.out",
        onUpdate: () => {
          el.textContent = fmt.format(Math.round(state.n));
        },
        onComplete: () => {
          el.textContent = fmt.format(value);
        },
      });
    },
    { dependencies: [value], scope: ref },
  );
  return (
    <span className={className}>
      <span className="sr-only">{fmt.format(value)}</span>
      <span ref={ref} aria-hidden="true">
        {fmt.format(value)}
      </span>
    </span>
  );
}
