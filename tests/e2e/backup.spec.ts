import { expect, test, type Page } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Sistem > Backup. Needs a server connected to Redis plus (for the email checks) the local
 * mocks from scripts/mock-backup-services.mjs: E2E_MAIL_DIR points at the captured mail.
 */
const admin = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
const staff = { email: process.env.E2E_STAFF_EMAIL, password: process.env.E2E_STAFF_PASSWORD };
const mailDir = process.env.E2E_MAIL_DIR;
const cronSecret = process.env.E2E_CRON_SECRET;

async function login(page: Page, identifier: string, password: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email atau UserID").fill(identifier);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(home);
}

function mailsAfter(since: number) {
  if (!mailDir || !existsSync(mailDir)) return [];
  return readdirSync(mailDir)
    .filter((f) => f.endsWith(".eml") && Number(f.split("-")[0]) >= since)
    .map((f) => readFileSync(join(mailDir, f), "utf8"));
}

test.describe("Backup & pemakaian", () => {
  test("tanpa sesi diarahkan ke /login", async ({ page }) => {
    await page.goto("/admin/backup");
    await expect(page).toHaveURL(/\/login/);
  });

  test("cron menolak permintaan tanpa CRON_SECRET", async ({ request }) => {
    const res = await request.get("/api/cron/usage-check");
    expect([401, 503]).toContain(res.status());
    if (cronSecret) {
      const wrong = await request.get("/api/cron/usage-check", { headers: { Authorization: "Bearer salah" } });
      expect(wrong.status()).toBe(401);
      const ok = await request.get("/api/cron/usage-check", { headers: { Authorization: `Bearer ${cronSecret}` } });
      expect(ok.status()).toBe(200);
      expect(await ok.json()).toMatchObject({ ok: true });
    }
  });

  test.describe("Superadmin", () => {
    test.skip(!admin.email || !admin.password, "akun uji tidak diset");
    test.setTimeout(120_000);

    test("lihat pemakaian, kirim backup ke email, unduh .rmsdb, pulihkan dengan mode gabung", async ({ page }, info) => {
      await login(page, admin.email!, admin.password!, /\/admin\/dashboard$/);
      await page.goto("/admin/backup");
      await expect(page.getByRole("heading", { level: 1, name: "Backup & Pemakaian" })).toBeVisible();

      if (mailDir) {
        // Mock Upstash reports 412.000 of 500.000 commands: 82.4%, above the 80% threshold.
        const commands = page.getByTestId("usage-commands");
        await expect(commands).toContainText("82.4% terpakai");
        await expect(commands).toContainText("Mendekati batas");
        await expect(page.getByRole("meter", { name: "Pemakaian Commands" })).toHaveAttribute("aria-valuenow", "82.4");
        await expect(page.getByTestId("usage-storage")).toContainText("Aman");

        const since = Date.now() - 1000;
        await page.getByRole("button", { name: "Kirim backup sekarang" }).click();
        await expect(page.getByText(/Backup dikirim ke \d+ email/)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId("backup-last")).toContainText("(manual)");
        await expect.poll(() => mailsAfter(since).filter((m) => m.includes("Backup manual")).length, { timeout: 10_000 }).toBeGreaterThan(0);
        const mail = mailsAfter(since).find((m) => m.includes("Backup manual"))!;
        expect(mail).toMatch(/filename="?rms-backup-\d{8}-\d{4}\.xlsx/);
        expect(mail).toMatch(/filename="?rms-backup-\d{8}-\d{4}\.rmsdb/);
      }

      // Download the restorable file.
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Unduh .rmsdb" }).click()]);
      expect(download.suggestedFilename()).toMatch(/^rms-backup-\d{8}-\d{4}\.rmsdb$/);
      const saved = info.outputPath("backup.rmsdb");
      await download.saveAs(saved);

      // Merge the same file back: nothing is added and nothing existing is touched.
      await page.getByLabel("File backup (.rmsdb)").setInputFiles(saved);
      await expect(page.getByRole("radio", { name: /Gabungkan/ })).toBeChecked();
      await page.getByRole("button", { name: "Gabungkan data" }).click();
      const result = page.getByRole("status", { name: "Hasil pemulihan" });
      await expect(result).toBeVisible({ timeout: 30_000 });
      const memberRow = result.getByRole("row", { name: /Data member/ });
      await expect(memberRow.getByRole("cell").nth(0)).toHaveText("0");
      await expect(memberRow.getByRole("cell").nth(2)).toHaveText("0");
      await expect(result.getByRole("row", { name: /Akun/ }).getByRole("cell").nth(0)).toHaveText("0");

      // Replace needs the typed confirmation.
      await page.getByLabel("File backup (.rmsdb)").setInputFiles(saved);
      await page.getByRole("radio", { name: /Ganti semua data/ }).check();
      await page.getByRole("button", { name: "Ganti semua data" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Ketik GANTI SEMUA" })).toBeVisible();

      // A file that is not a backup is refused with a clear message.
      await page.getByRole("radio", { name: /Gabungkan/ }).check();
      await page.getByLabel("File backup (.rmsdb)").setInputFiles({ name: "palsu.rmsdb", mimeType: "application/octet-stream", buffer: Buffer.from("bukan backup") });
      await page.getByRole("button", { name: "Gabungkan data" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "bukan backup RMS" })).toBeVisible();
    });
  });

  test.describe("Staff", () => {
    test.skip(!staff.email || !staff.password, "akun uji tidak diset");

    test("tidak bisa membuka halaman, mengunduh, atau memulihkan", async ({ page }) => {
      await login(page, staff.email!, staff.password!, /\/staff\/dashboard$/);
      await expect(page.getByRole("link", { name: "Backup" })).toHaveCount(0);
      await page.goto("/admin/backup");
      await expect(page).toHaveURL(/\/staff\/dashboard$/);
      const dl = await page.request.get("/api/admin/backup/download?format=rmsdb");
      expect(dl.status()).toBe(403);
      const up = await page.request.post("/api/admin/backup/restore", { multipart: { mode: "merge", file: { name: "x.rmsdb", mimeType: "application/octet-stream", buffer: Buffer.from("x") } } });
      expect(up.status()).toBe(403);
    });
  });
});
