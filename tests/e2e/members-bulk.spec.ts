import { expect, test, type Page } from "@playwright/test";

/**
 * Hapus & pulihkan massal di "Semua Data Member". Butuh server yang terhubung ke Redis berisi akun
 * Superadmin uji: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD. Tanpa variabel itu, tes dilewati.
 * Data member dibuat dengan UserID unik per run + project (pasangan tetap tercadang setelah dihapus).
 */
const admin = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };

async function login(page: Page, identifier: string, password: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email atau UserID").fill(identifier);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(home);
}

test.describe("Superadmin: hapus & pulihkan data member massal", () => {
  test.skip(!admin.email || !admin.password, "akun uji tidak diset");
  test.setTimeout(120_000);

  test("pilih 2 data, hapus massal (soft delete), lalu pulihkan", async ({ page }, info) => {
    const tag = `E2EB${Date.now().toString(36).toUpperCase()}${info.project.name.slice(0, 1).toUpperCase()}`;
    const rows = [0, 1, 2].map((i) => ({ userId: `${tag}U${i}`, phoneNumber: `0813000000${i}`, referral: `${tag}R${i}` }));

    await login(page, admin.email!, admin.password!, /\/admin\/dashboard$/);
    const origin = new URL(page.url()).origin;

    // 1. Buat 3 data member lewat API input massal (cookie sesi ikut dari halaman).
    const created = await page.request.post("/api/referrals/bulk", {
      headers: { Origin: origin, "Content-Type": "application/json" },
      data: { rows, idempotencyKey: `e2e_bulk_${tag}` },
    });
    expect(created.ok()).toBe(true);
    expect((await created.json()).summary.accepted).toBe(3);

    // 2. Pilih 2 data di halaman Semua Data Member (difilter ke data run ini).
    await page.goto(`/admin/members?q=${tag}`);
    const box = (i: number) => page.getByRole("checkbox", { name: `Pilih ${rows[i]!.userId} ${rows[i]!.referral}`, exact: true });
    await expect(box(0)).toBeVisible();
    await expect(box(2)).toBeVisible();
    await box(0).check();
    await box(1).check();

    const bar = page.getByRole("region", { name: "Tindakan untuk data terpilih" });
    await expect(bar).toContainText("2 data dipilih");
    await expect(bar.getByRole("button", { name: /Pulihkan/ })).toHaveCount(0); // filter Aktif: tidak ada pulihkan

    // 3. Hapus massal dengan konfirmasi.
    await bar.getByRole("button", { name: "Hapus 2 data" }).click();
    const confirmDelete = page.getByRole("alertdialog", { name: "Hapus 2 data member?" });
    await expect(confirmDelete).toContainText("Dihapus");
    await expect(confirmDelete).toContainText("tetap tercadang");
    await confirmDelete.getByRole("button", { name: "Hapus 2 data" }).click();
    await expect(confirmDelete).toBeHidden();
    await expect(page.getByText("2 data dihapus.").first()).toBeVisible();
    await expect(bar).toBeHidden();

    // Daftar aktif tinggal 1 data.
    await expect(box(0)).toHaveCount(0);
    await expect(box(1)).toHaveCount(0);
    await expect(box(2)).toBeVisible();

    // 4. Filter Semua: dua data tampil berstatus Dihapus.
    await page.getByLabel("Status").selectOption("all");
    await expect(page).toHaveURL(/status=all/);
    await expect(box(0)).toBeVisible();
    await expect(box(1)).toBeVisible();
    await expect(box(2)).toBeVisible();
    const list = page.getByRole("region", { name: "Daftar data member" });
    await expect(list.getByText("Dihapus", { exact: true }).filter({ visible: true })).toHaveCount(2);

    // 5. Filter Dihapus: pilih semua di halaman ini lalu pulihkan.
    await page.getByLabel("Status").selectOption("deleted");
    await expect(page).toHaveURL(/status=deleted/);
    await expect(box(2)).toHaveCount(0);
    await expect(box(0)).toBeVisible();
    await expect(bar).toBeHidden(); // pilihan direset saat filter berubah
    await page.getByRole("checkbox", { name: "Pilih semua data di halaman ini" }).check();
    await expect(bar).toContainText("2 data dipilih");
    await expect(bar.getByRole("button", { name: /^Hapus/ })).toHaveCount(0);
    await bar.getByRole("button", { name: "Pulihkan 2 data" }).click();
    const confirmRestore = page.getByRole("alertdialog", { name: "Pulihkan 2 data member?" });
    await confirmRestore.getByRole("button", { name: "Pulihkan 2 data" }).click();
    await expect(confirmRestore).toBeHidden();
    await expect(page.getByText("2 data dipulihkan.").first()).toBeVisible();
    await expect(box(0)).toHaveCount(0);

    // 6. Kembali aktif semua.
    await page.getByLabel("Status").selectOption("active");
    await expect(box(0)).toBeVisible();
    await expect(box(1)).toBeVisible();
    await expect(box(2)).toBeVisible();

    // Pasangan yang pernah dihapus tetap tercadang: input ulang = duplikat.
    const again = await page.request.post("/api/referrals/bulk", {
      headers: { Origin: origin, "Content-Type": "application/json" },
      data: { rows: [rows[0]], idempotencyKey: `e2e_bulk_again_${tag}` },
    });
    expect((await again.json()).summary.duplicate).toBe(1);

    // Bersihkan: soft delete lewat REST bulk (Origin sama).
    const cleanup = await page.request.get(`/api/referrals?q=${tag}`);
    if (cleanup.ok()) {
      const body = (await cleanup.json()) as { rows?: { id: string }[] };
      const toDelete = (body.rows ?? []).map((r) => r.id);
      if (toDelete.length) {
        const res = await page.request.post("/api/admin/referrals/bulk", {
          headers: { Origin: origin, "Content-Type": "application/json" },
          data: { action: "delete", ids: toDelete },
        });
        expect(res.ok()).toBe(true);
        expect((await res.json()).affected).toBe(toDelete.length);
      }
    }
  });
});
