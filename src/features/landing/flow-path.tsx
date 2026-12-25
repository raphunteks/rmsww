"use client";
import { useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/motion/gsap";

/** Garis alur yang tergambar mengikuti scroll di bagian "Cara kerja". */
export function FlowPath() {
  const ref = useRef<SVGSVGElement>(null);
  useGSAP(
    () => {
      const path = ref.current?.querySelector<SVGPathElement>("[data-flow]");
      if (!path || prefersReducedMotion()) return;
      gsap.fromTo(
        path,
        { drawSVG: "0%" },
        {
          drawSVG: "100%",
          ease: "none",
          scrollTrigger: { trigger: ref.current, start: "top 75%", end: "bottom 45%", scrub: 0.6 },
        },
      );
    },
    { scope: ref },
  );
  return (
    <svg ref={ref} aria-hidden viewBox="0 0 40 600" preserveAspectRatio="none" className="absolute top-0 left-[19px] hidden h-full w-10 md:block">
      <path d="M20 0 C 4 120, 36 200, 20 300 S 4 480, 20 600" fill="none" stroke="var(--color-border-strong)" strokeWidth="2" strokeDasharray="4 6" />
      <path data-flow d="M20 0 C 4 120, 36 200, 20 300 S 4 480, 20 600" fill="none" stroke="var(--color-marker)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
