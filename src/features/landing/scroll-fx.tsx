"use client";
import { useRef } from "react";
import { gsap, useGSAP, ScrollTrigger, prefersReducedMotion } from "@/lib/motion/gsap";
import { cn } from "@/lib/utils";

/**
 * Garis kemajuan baca di tepi kiri halaman, disinkronkan ke scroll (scrub).
 * Dekoratif: aria-hidden, dan diam saat reduced-motion.
 */
export function ScrollRail() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const bar = ref.current?.querySelector("[data-bar]");
      if (!bar || prefersReducedMotion()) return;
      gsap.fromTo(
        bar,
        { scaleY: 0 },
        { scaleY: 1, ease: "none", scrollTrigger: { trigger: document.documentElement, start: "top top", end: "bottom bottom", scrub: 0.4 } },
      );
    },
    { scope: ref },
  );
  return (
    <div ref={ref} aria-hidden className="pointer-events-none fixed top-0 bottom-0 left-4 z-20 hidden w-px bg-border md:block lg:left-6">
      <div data-bar className="h-full w-px origin-top scale-y-0 bg-marker motion-reduce:scale-y-100" />
    </div>
  );
}

/**
 * Mobile (< 768px, saat garis kiri disembunyikan): bar kemajuan baca tipis di tepi bawah header
 * yang sticky, scaleX mengikuti scroll (scrub). Dekoratif: aria-hidden, disembunyikan saat
 * reduced-motion.
 */
export function ReadingProgress() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const bar = ref.current?.querySelector("[data-bar]");
      if (!bar) return;
      const mm = gsap.matchMedia();
      mm.add("(max-width: 767px) and (prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          bar,
          { scaleX: 0 },
          { scaleX: 1, ease: "none", scrollTrigger: { trigger: document.documentElement, start: "top top", end: "bottom bottom", scrub: 0.3 } },
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <div
      ref={ref}
      aria-hidden
      data-testid="reading-progress"
      className="pointer-events-none absolute inset-x-0 -bottom-px h-0.5 md:hidden motion-reduce:hidden"
    >
      <div data-bar className="h-full w-full origin-left scale-x-0 bg-marker" />
    </div>
  );
}

/** Posisi awal pemicu: di layar kecil dipicu lebih awal agar konten tidak terlambat muncul. */
const SMALL = "(max-width: 1023px)";

/**
 * Judul yang muncul kata demi kata saat masuk layar. Teks hanya ada sekali di DOM
 * (tiap kata dibungkus span), jadi mesin pencari dan pembaca layar membaca kalimat utuh.
 */
export function RevealWords({
  text,
  as: Tag = "h2",
  className,
}: {
  text: string;
  as?: "h2" | "h3" | "p";
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || prefersReducedMotion()) return;
      const words = el.querySelectorAll<HTMLElement>("[data-w]");
      gsap.set(words, { yPercent: 105, opacity: 0 });
      ScrollTrigger.create({
        trigger: el,
        start: window.matchMedia(SMALL).matches ? "top 92%" : "top 85%",
        once: true,
        onEnter: () =>
          gsap.to(words, { yPercent: 0, opacity: 1, duration: 0.9, ease: "expo.out", stagger: 0.045, clearProps: "transform,opacity" }),
      });
    },
    { scope: ref },
  );
  const words = text.split(" ");
  return (
    <Tag ref={ref} className={className}>
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <span data-w className="inline-block">
            {w}
          </span>
          {i < words.length - 1 ? "\u00a0" : null}
        </span>
      ))}
    </Tag>
  );
}

/** Anak bertanda [data-rise] naik bergantian saat bagian masuk layar. */
export function Rise({ children, className, stagger = 0.08 }: { children: React.ReactNode; className?: string; stagger?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const root = ref.current;
      if (!root || prefersReducedMotion()) return;
      const items = gsap.utils.toArray<HTMLElement>("[data-rise]", root);
      if (!items.length) return;
      gsap.set(items, { autoAlpha: 0, y: 28 });
      ScrollTrigger.batch(items, {
        start: window.matchMedia(SMALL).matches ? "top 94%" : "top 88%",
        once: true,
        onEnter: (batch) => gsap.to(batch, { autoAlpha: 1, y: 0, duration: 0.8, ease: "expo.out", stagger, overwrite: true, clearProps: "transform" }),
      });
    },
    { scope: ref },
  );
  return (
    <div ref={ref} className={cn(className)}>
      {children}
    </div>
  );
}
