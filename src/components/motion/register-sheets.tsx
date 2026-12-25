"use client";
import { useEffect, useRef } from "react";

/**
 * Lazy-loads Three.js only on large screens with WebGL, after first paint and idle.
 * The sign-in panel is complete without it (no-JS / mobile / no WebGL).
 */
export function RegisterSheets() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !window.matchMedia("(min-width: 1024px)").matches) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    const start = () =>
      import("./register-sheets-scene").then((m) => {
        if (!cancelled) dispose = m.mountRegisterSheets(canvas);
      });
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const handle = idle ? idle(start) : window.setTimeout(start, 300);
    return () => {
      cancelled = true;
      if (!idle) window.clearTimeout(handle);
      dispose?.();
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-0" />;
}
