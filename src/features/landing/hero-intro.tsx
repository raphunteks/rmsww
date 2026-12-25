"use client";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";

const spring = { type: "spring", stiffness: 90, damping: 20 } as const;

/** Intro hero (Motion): blok teks naik bergantian saat halaman dibuka. */
export function HeroCopy({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : "hidden"}
      animate="show"
      variants={{ show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } } }}
      className="max-w-[40rem]"
    >
      {children}
    </motion.div>
  );
}

export function HeroItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={{ hidden: { opacity: 0, y: 26 }, show: { opacity: 1, y: 0, transition: spring } }} className={className}>
      {children}
    </motion.div>
  );
}

/**
 * Tanda brand di hero: lembar register bergaris dengan huruf R, melayang pelan,
 * bergeser sedikit saat halaman di-scroll (parallax).
 */
export function HeroMark() {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 600], [0, reduced ? 0 : -60]);
  const rotate = useTransform(scrollY, [0, 600], [0, reduced ? 0 : -4]);
  return (
    <motion.div
      aria-hidden
      initial={reduced ? false : { opacity: 0, scale: 0.92, rotate: -6 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      transition={{ ...spring, delay: 0.2 }}
      style={{ y, rotate }}
      className="relative mx-auto aspect-square w-full max-w-[240px] sm:max-w-[320px] lg:max-w-[420px]"
    >
      <div className="absolute inset-[8%] rounded-[2rem] bg-primary/10 blur-3xl lg:rounded-[2.75rem]" />
      <motion.div
        animate={reduced ? undefined : { y: [0, -10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="relative size-full overflow-hidden rounded-[2rem] lg:rounded-[2.75rem] bg-[linear-gradient(150deg,#2a62b0_0%,#1d4e89_45%,#10233f_100%)] shadow-[0_40px_80px_-40px_rgba(16,35,63,0.7)]"
      >
        <svg viewBox="0 0 400 400" className="absolute inset-0 size-full">
          {Array.from({ length: 9 }, (_, i) => (
            <line key={i} x1="0" x2="400" y1={60 + i * 36} y2={60 + i * 36} stroke="white" strokeOpacity="0.08" />
          ))}
          <line x1="78" x2="78" y1="0" y2="400" stroke="#e0a526" strokeOpacity="0.55" strokeWidth="2" />
          <circle cx="200" cy="200" r="132" fill="none" stroke="white" strokeOpacity="0.16" strokeDasharray="4 8" />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-[6.5rem] leading-none font-extrabold text-white sm:text-[8.5rem] lg:text-[11rem]">R</span>
        <span className="absolute top-[18%] right-[16%] h-2 w-9 rounded-full bg-[#e0a526] sm:h-3 sm:w-14" />
        <motion.span
          initial={reduced ? false : { opacity: 0, scale: 1.6, rotate: -14 }}
          animate={{ opacity: 1, scale: 1, rotate: -9 }}
          transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.9 }}
          className="absolute bottom-[14%] left-[14%] rounded-md border-2 border-white/85 px-2 py-0.5 text-xs font-extrabold sm:border-[3px] sm:px-3 sm:py-1 sm:text-sm tracking-wide text-white/90"
        >
          TERCATAT
        </motion.span>
      </motion.div>
    </motion.div>
  );
}
