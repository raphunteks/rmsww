"use client";
import { MotionConfig } from "motion/react";

/** Motion (ex Framer Motion) respects prefers-reduced-motion app-wide. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </MotionConfig>
  );
}
