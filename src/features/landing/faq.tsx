"use client";
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FaqItem {
  q: string;
  a: string;
}

/** Akordeon tanya jawab (Motion). Jawaban tetap ada di HTML awal untuk mesin pencari lewat JSON-LD di halaman. */
export function Faq({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<number | null>(0);
  const reduced = useReducedMotion();
  const base = useId();
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((it, i) => {
        const isOpen = open === i;
        const id = `${base}-${i}`;
        return (
          <li key={it.q} data-rise>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={id}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex min-h-16 w-full items-center justify-between gap-6 py-5 text-left text-lg font-semibold transition-colors hover:text-primary"
              >
                {it.q}
                <Plus aria-hidden className={cn("size-5 shrink-0 text-muted transition-transform duration-300", isOpen && "rotate-45 text-primary")} />
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={id}
                  role="region"
                  initial={reduced ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduced ? undefined : { height: 0, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 140, damping: 22 }}
                  className="overflow-hidden"
                >
                  <p className="max-w-[60ch] pb-6 text-muted">{it.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}
