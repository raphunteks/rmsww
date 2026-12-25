"use client";
import { useRef } from "react";
import { gsap, useGSAP, SplitText, prefersReducedMotion } from "@/lib/motion/gsap";

/** Line-masked headline reveal (SplitText, screen-reader safe via aria:"auto"). */
export function SplitHeading({
  children,
  className,
  as: Tag = "p",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "p" | "h1" | "h2";
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      if (!ref.current || prefersReducedMotion()) return;
      SplitText.create(ref.current, {
        type: "lines",
        aria: "none", // the accessible copy is the sr-only text below
        mask: "lines",
        autoSplit: true,
        onSplit(self) {
          return gsap.from(self.lines, { yPercent: 110, duration: 1.05, ease: "expo.out", stagger: 0.08, delay: 0.1 });
        },
      });
    },
    { scope: ref },
  );
  return (
    <Tag className={className}>
      <span className="sr-only">{children}</span>
      <span ref={ref} aria-hidden="true" className="block">
        {children}
      </span>
    </Tag>
  );
}
