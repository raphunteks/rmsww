import type { SimpleIcon } from "simple-icons";

/** Perceived (gamma-encoded) luminance of a 6-digit hex color, 0..1. */
export function hexLuminance(hex: string): number {
  const n = Number.parseInt(hex, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Brand fill, or the foreground token when the brand color would vanish on light/cream backgrounds. */
export function logoFill(hex: string): string {
  return hexLuminance(hex) > 0.85 ? "var(--color-foreground)" : `#${hex}`;
}

function monogramFrom(name: string): string {
  return name
    .split(/[\s.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function BrandLogo({ name, icon, monogram }: { name: string; icon?: SimpleIcon; monogram?: string }) {
  if (icon) {
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-surface-2">
        <svg viewBox="0 0 24 24" role="img" aria-label={`${name} logo`} className="size-6" fill={logoFill(icon.hex)}>
          <path d={icon.path} />
        </svg>
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={`${name} (monogram)`}
      className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-bold text-primary"
    >
      <span aria-hidden>{monogram ?? monogramFrom(name)}</span>
    </span>
  );
}
