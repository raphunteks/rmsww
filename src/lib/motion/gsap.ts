"use client";
/**
 * Single GSAP entry point for the app. Plugins are registered once, here, at module
 * scope (never inside a component that re-renders). All GSAP plugins are free in
 * the public `gsap` package — no auth token or private registry.
 */
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin);

/** Motion language tokens (one easing family: expo). Mirrors globals.css. */
export const MOTION = {
  fast: 0.18,
  base: 0.4,
  slow: 0.9,
  ease: "expo.out",
  easeInOut: "expo.inOut",
  stagger: 0.06,
} as const;

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export { gsap, useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin };
