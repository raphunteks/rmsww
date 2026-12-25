import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Halaman Tech Stack (khusus Superadmin). Tes login butuh server yang terhubung ke Redis:
 *   E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (Superadmin), opsional E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD.
 */
const admin = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
const staff = { email: process.env.E2E_STAFF_EMAIL, password: process.env.E2E_STAFF_PASSWORD };
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  dependencies: Record<string, string>;
};

async function login(page: Page, identifier: string, password: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email atau UserID").fill(identifier);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(home);
}

/** Sidebar is hidden below lg; open the mobile menu first when needed. */
async function openNav(page: Page) {
  // Below lg (1024px) the sidebar is replaced by a drawer. Decide from the viewport, not from
  // isVisible(): right after login the dashboard may not have rendered yet.
  if ((page.viewportSize()?.width ?? 1280) >= 1024) return;
  const menu = page.getByRole("button", { name: "Buka menu" });
  await expect(menu).toBeVisible();
  // Klik ulang sampai laci terbuka: tombol baru berfungsi setelah halaman selesai hydrate.
  await expect(async () => {
    await menu.click();
    await expect(page.getByRole("dialog", { name: "Menu navigasi" })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
}

test.describe("Tech Stack", () => {
  test("tanpa sesi diarahkan ke /login", async ({ page }) => {
    await page.goto("/admin/tech-stack");
    await expect(page).toHaveURL(/\/login/);
  });

  test.describe("Superadmin", () => {
    test.skip(!admin.email || !admin.password, "akun uji tidak diset");

    test("buka dari sidebar, logo dan versi tampil", async ({ page }) => {
      await login(page, admin.email!, admin.password!, /\/admin\/dashboard$/);
      await openNav(page);
      await page.getByRole("link", { name: "Tech Stack" }).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/\/admin\/tech-stack$/);
      await expect(page.getByRole("heading", { level: 1, name: "Tech Stack" })).toBeVisible();
      await expect(page.getByRole("img", { name: /^Next\.js logo$/ })).toBeVisible();
      await expect(page.getByRole("img", { name: /^React logo$/ })).toBeVisible();

      const nextCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Next.js", exact: true }) });
      await expect(nextCard.getByText(pkg.dependencies.next!, { exact: true })).toBeVisible();

      const external = nextCard.getByRole("link", { name: /Situs resmi/ });
      await expect(external).toHaveAttribute("target", "_blank");
      await expect(external).toHaveAttribute("rel", "noopener noreferrer");

      for (const title of ["Frontend", "Animasi & Visual", "Backend & Data", "Keamanan", "Pengujian & Kualitas", "Deploy & Infrastruktur"]) {
        await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })).toBeVisible();
      }
    });
  });

  test.describe("Staff", () => {
    test.skip(!staff.email || !staff.password, "akun staff uji tidak diset");

    test("tidak bisa membuka halaman dan tidak ada menu Tech Stack", async ({ page }) => {
      await login(page, staff.email!, staff.password!, /\/staff\/dashboard$/);
      await openNav(page);
      await expect(page.getByRole("link", { name: "Tech Stack" })).toHaveCount(0);
      await page.goto("/admin/tech-stack");
      await expect(page).toHaveURL(/\/staff\/dashboard$/);
    });
  });
});
