"use client";
import { useRef } from "react";
import { gsap, useGSAP, ScrollTrigger, prefersReducedMotion } from "@/lib/motion/gsap";

/**
 * Reveals `[data-reveal]` children that start below the fold, once, in batches.
 * Anything already visible at mount is never hidden (protects LCP, deep links and
 * refreshes). Without JS or with reduced motion, content is simply visible.
 */
export function RevealGroup({ children, className }: { children: React.ReactNode; className?: string }) {
  const scope = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const root = scope.current;
      if (!root || prefersReducedMotion()) return;
      const items = gsap.utils.toArray<HTMLElement>("[data-reveal]", root).filter(
        (el) => el.getBoundingClientRect().top > window.innerHeight * 0.92,
      );
      if (!items.length) return;
      gsap.set(items, { autoAlpha: 0, y: 20 });
      ScrollTrigger.batch(items, {
        start: "top 92%",
        once: true,
        onEnter: (batch) =>
          gsap.to(batch, {
            autoAlpha: 1,
            y: 0,
            duration: 0.7,
            ease: "expo.out",
            stagger: 0.06,
            overwrite: true,
            clearProps: "transform,willChange",
          }),
      });
    },
    { scope },
  );
  return (
    <div ref={scope} className={className}>
      {children}
    </div>
  );
}
