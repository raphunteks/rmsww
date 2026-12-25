import { expect, test, type Page } from "@playwright/test";

/**
 * Kelola Staff end to end. Butuh server yang terhubung ke Redis berisi akun Superadmin uji:
 *   E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD. Tanpa variabel itu, tes dilewati.
 * Tes ini membuat akun staff dengan UserID unik per run dan menghapusnya lagi di akhir.
 */
const admin = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };

async function login(page: Page, identifier: string, password: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email atau UserID").fill(identifier);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(home);
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Menu akun" }).first().click();
  await page.getByText("Keluar", { exact: true }).click();
  await page.waitForURL(/\/login/);
}

async function createStaff(page: Page, fullName: string, username: string, password: string) {
  await page.getByRole("button", { name: "Tambah staff" }).click();
  const dialog = page.getByRole("dialog", { name: "Tambah staff" });
  await dialog.getByLabel("Nama lengkap").fill(fullName);
  await dialog.getByLabel("UserID").fill(username);
  // Email dibiarkan kosong: akun hanya punya UserID.
  await dialog.getByLabel("Kata sandi awal").fill(password);
  await dialog.getByRole("button", { name: "Tambah staff" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: fullName, exact: true })).toBeVisible();
}

async function openRowAction(page: Page, name: string, item: string) {
  await page.getByRole("button", { name: `Aksi untuk ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("Superadmin: kelola staff", () => {
  test.skip(!admin.email || !admin.password, "akun uji tidak diset");
  test.setTimeout(120_000);

  test("buat staff dengan UserID, masuk sebagai staff, ubah, atur kata sandi, hapus massal", async ({ page }, info) => {
    const tag = `${Date.now().toString(36)}${info.project.name.slice(0, 1)}`;
    const username = `e2e.${tag}`;
    const name = `E2E Staff ${tag}`;
    const edited = `${name} Ubah`;
    const password = `Awal${tag}12345`;
    const newPassword = `Baru${tag}67890`;

    // 1. Superadmin membuat staff tanpa email.
    await login(page, admin.email!, admin.password!, /\/admin\/dashboard$/);
    await page.goto("/admin/staff");
    await createStaff(page, name, username, password);
    await logout(page);

    // 2. Staff masuk memakai UserID (huruf besar juga diterima karena dinormalisasi).
    await login(page, username.toUpperCase(), password, /\/staff\/dashboard$/);
    await logout(page);

    // 3. Superadmin mengubah data lewat menu Aksi.
    await login(page, admin.email!, admin.password!, /\/admin\/dashboard$/);
    await page.goto("/admin/staff");
    await openRowAction(page, name, "Ubah data");
    const editDialog = page.getByRole("dialog", { name: "Ubah data staff" });
    await expect(editDialog.getByLabel("UserID")).toHaveValue(username);
    await editDialog.getByLabel("Nama lengkap").fill(edited);
    await editDialog.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(editDialog).toBeHidden();
    await expect(page.getByRole("link", { name: edited, exact: true })).toBeVisible();

    // 4. Atur kata sandi baru lewat menu Aksi.
    await openRowAction(page, edited, "Atur kata sandi");
    const pwDialog = page.getByRole("dialog", { name: "Atur kata sandi" });
    await pwDialog.getByLabel("Kata sandi baru", { exact: true }).fill(newPassword);
    await pwDialog.getByLabel("Ulangi kata sandi baru").fill(newPassword);
    await pwDialog.getByRole("button", { name: "Simpan kata sandi" }).click();
    await expect(pwDialog).toBeHidden();
    await expect(page.getByText("Kata sandi baru disimpan.")).toBeVisible();

    // 5. Dua staff lagi, pilih dengan kotak centang, hapus massal ke staff yang diubah.
    const a = `E2E Hapus A ${tag}`;
    const b = `E2E Hapus B ${tag}`;
    await createStaff(page, a, `e2e.a.${tag}`, password);
    await createStaff(page, b, `e2e.b.${tag}`, password);
    await page.getByRole("checkbox", { name: `Pilih ${a}`, exact: true }).check();
    await page.getByRole("checkbox", { name: `Pilih ${b}`, exact: true }).check();
    await expect(page.getByRole("region", { name: "Tindakan untuk staff terpilih" })).toContainText("2 staff dipilih");
    await page.getByRole("button", { name: "Hapus 2 staff" }).click();

    const delDialog = page.getByRole("dialog", { name: "Hapus 2 staff?" });
    await expect(delDialog.getByText(a)).toBeVisible();
    await expect(delDialog.getByText(b)).toBeVisible();
    const target = delDialog.getByLabel("Pindahkan data member mereka ke");
    await expect(target.locator("option", { hasText: a })).toHaveCount(0);
    await target.selectOption({ label: edited });
    await delDialog.getByRole("button", { name: "Hapus permanen" }).click();
    await expect(delDialog).toBeHidden();
    await expect(page.getByText(/2 staff dihapus, \d+ data member dipindahkan\./)).toBeVisible();
    await expect(page.getByRole("link", { name: a, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: b, exact: true })).toHaveCount(0);

    // 6. Bersihkan: hapus staff pertama lewat menu Aksi (data dipindahkan ke Superadmin).
    await openRowAction(page, edited, "Hapus");
    const single = page.getByRole("dialog", { name: `Hapus ${edited}?` });
    await single.getByRole("button", { name: "Hapus permanen" }).click();
    await expect(single).toBeHidden();
    await expect(page.getByRole("link", { name: edited, exact: true })).toHaveCount(0);
  });
});
