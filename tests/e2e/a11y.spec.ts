import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = ["/", "/login", "/reset-password"];

for (const path of PAGES) {
  // Animasi scroll sengaja meninggalkan elemen di bawah layar pada opacity parsial sampai di-scroll.
  // Kontras dinilai pada keadaan akhir (reduced motion), seperti yang dilihat pengguna setelah animasi selesai.
  test(`axe: ${path} has no WCAG 2.2 A/AA violations (light)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForTimeout(1200); // let the reveal animation settle
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });

  test(`axe: ${path} has no violations (tema krem)`, async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    await ctx.addInitScript(() => localStorage.setItem("theme", "cream"));
    const page = await ctx.newPage();
    await page.goto(path);
    await expect(page.locator("html")).toHaveClass(/cream/);
    await page.waitForTimeout(1200);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    await ctx.close();
  });
}

test("no horizontal overflow from 320px to 1920px", async ({ browser }) => {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await ctx.newPage();
    await page.goto("/login");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, `overflow at ${width}px`).toBe(false);
    await ctx.close();
  }
});

test("reduced motion: content is complete, nothing stuck invisible", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.waitForTimeout(800);
  const hidden = await page.evaluate(
    () => [...document.querySelectorAll("h1, p, label, button, input")].filter((e) => getComputedStyle(e).opacity === "0").length,
  );
  expect(hidden).toBe(0);
  // The visible (aria-hidden) copy of the headline is rendered and not hidden by a reveal.
  await expect(page.locator("aside p", { hasText: "Satu pasangan UserID dan Referral" }).first()).toBeVisible();
  await ctx.close();
});

test("keyboard: tab order reaches every login control with a visible focus ring", async ({ page }) => {
  await page.goto("/login");
  const seen: string[] = [];
  // "Email atau UserID" is autofocused; the remaining controls: password, show-password, submit, forgot link.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement;
      const s = getComputedStyle(a);
      return { label: a.getAttribute("aria-label") ?? a.textContent?.trim() ?? a.id, outline: s.outlineStyle !== "none" && s.outlineWidth !== "0px" };
    });
    seen.push(info.label ?? "");
    expect(info.outline, `focus ring on ${info.label}`).toBe(true);
  }
  expect(seen.join("|")).toMatch(/Masuk/);
});

test("security headers are present on HTML responses", async ({ request }) => {
  const r = await request.get("/login");
  const h = r.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("connect-src 'self'");
  const script = h["content-security-policy"]!.split(";").find((d) => d.trim().startsWith("script-src"))!;
  expect(script).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
  expect(script).toContain("'strict-dynamic'");
  expect(script).not.toContain("'unsafe-inline'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("nonce CSP: no violations while the login page, theme script and Three.js scene run", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to (execute|load|apply)/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/login");
  await page.waitForTimeout(2500); // idle-loaded Three.js chunk + reveal
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.classList.contains("light") || document.documentElement.classList.contains("dark"))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("canvas")!).opacity)).toBe("1");
  await ctx.close();
});
