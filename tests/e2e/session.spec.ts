import { expect, test, type Page } from "@playwright/test";

/**
 * Alur sesi dengan akun sungguhan. Butuh server yang terhubung ke Redis berisi akun uji:
 *   E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (Superadmin), opsional E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD.
 * Tanpa variabel itu, tes dilewati.
 */
const admin = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
const staff = { email: process.env.E2E_STAFF_EMAIL, password: process.env.E2E_STAFF_PASSWORD };

async function login(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email atau UserID").fill(identifier);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
}

for (const [role, cred, home] of [
  ["Superadmin", admin, "/admin/dashboard"],
  ["Staff", staff, "/staff/dashboard"],
] as const) {
  test.describe(`${role}: sesi aktif`, () => {
    test.skip(!cred.email || !cred.password, "akun uji tidak diset");

    test("/login dan /reset-password mengarah ke dashboard sampai logout", async ({ page }) => {
      await login(page, cred.email!, cred.password!);
      await expect(page).toHaveURL(new RegExp(`${home}$`));

      await page.goto("/login");
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await page.goto("/reset-password");
      await expect(page).toHaveURL(new RegExp(`${home}$`));

      await page.goto("/");
      await expect(page.getByRole("link", { name: "Buka dashboard" }).first()).toHaveAttribute("href", home);

      // Dashboard menampilkan tile KPI baru
      await page.goto(home);
      await expect(page.getByText("Diterima hari ini", { exact: false }).first()).toBeVisible();
      await expect(page.getByRole("list", { name: "Komposisi kiriman hari ini" })).toBeVisible();

      // Logout lewat menu akun → /login kembali menampilkan formulir
      await page.getByRole("button", { name: "Menu akun" }).first().click();
      await page.getByText("Keluar", { exact: true }).click();
      await page.waitForURL(/\/login/);
      await page.goto("/login");
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { level: 1, name: "Masuk ke RMS" })).toBeVisible();
    });
  });
}
