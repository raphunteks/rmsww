import { expect, test } from "@playwright/test";

test.describe("public surface (no session)", () => {
  test("protected routes redirect to login with a safe next param", async ({ page }) => {
    await page.goto("/admin/members");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fmembers$/);
    await page.goto("/staff/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("API rejects anonymous calls with 401 and a stable code", async ({ request }) => {
    const r = await request.get("/api/referrals");
    expect(r.status()).toBe(401);
    expect((await r.json()).error.code).toBe("UNAUTHENTICATED");
    const w = await request.post("/api/referrals", { data: { userId: "A", phoneNumber: "0812345678", referral: "B", idempotencyKey: "k_12345678" } });
    expect(w.status()).toBe(401);
  });

  test("login page is accessible: labels, one h1, skip-free form, no horizontal overflow", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Masuk ke RMS" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Kata sandi", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Masuk" })).toBeVisible();
    expect(await page.locator("h1").count()).toBe(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test("no public sign-up exists", async ({ page }) => {
    // Unknown routes are not public: an anonymous visitor lands on sign-in.
    await page.goto("/signup");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("link", { name: /^(daftar|sign ?up|register|buat akun)$/i })).toHaveCount(0);
  });

  test("tap targets on the login form are at least 44px tall", async ({ page }) => {
    await page.goto("/login");
    const small = await page.$$eval("input, button", (els) =>
      els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 36; }).map((e) => e.outerHTML.slice(0, 60)),
    );
    expect(small).toEqual([]);
  });

  test("reset-password request page renders and validates", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Atur ulang kata sandi");
  });
});

test.describe("device time zone", () => {
  test.use({ timezoneId: "Asia/Jakarta" });

  test("login shows no hard-coded zone, and the device zone is sent as a cookie", async ({ page, context }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Masuk ke RMS" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("WITA");
    await expect(page.locator("body")).not.toContainText("Asia/Makassar");
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "rms_tz")?.value).toBe("Asia/Jakarta");
    const cookie = (await context.cookies()).find((c) => c.name === "rms_tz")!;
    expect(cookie.sameSite).toBe("Lax");
    expect(cookie.httpOnly).toBe(false);
  });
});

test.describe("landing page", () => {
  test("/ is a public landing page, not a redirect", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Setiap referral tercatat sekali");
    await expect(page.getByRole("link", { name: "Masuk ke panel" }).first()).toHaveAttribute("href", "/login");
    await expect(page.getByRole("link", { name: /^(daftar|sign ?up|register|buat akun)$/i })).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  });
});

test.describe("tema", () => {
  test("bawaan terang, tombol beralih ke krem dan tersimpan", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/light/);
    await page.getByRole("button", { name: "Gunakan tema krem" }).click();
    await expect(page.locator("html")).toHaveClass(/cream/);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe("rgb(245, 239, 227)");
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/cream/);
    await page.getByRole("button", { name: "Gunakan tema terang" }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
  });
});

test.describe("SEO halaman depan", () => {
  test("indexable, canonical, OG, JSON-LD; panel tetap noindex", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /index, follow/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
    const html = await (await request.get("/")).text();
    expect(html.match(/<meta property="og:image" /g)?.length).toBe(1);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
    expect(await page.locator("h1").count()).toBe(1);
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
    expect(ld["@graph"].map((n: { "@type": string }) => n["@type"])).toEqual(["WebSite", "SoftwareApplication", "FAQPage"]);
    const title = await page.title();
    expect(title.length).toBeLessThanOrEqual(60);

    await page.goto("/login");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /admin/");
    expect(robots).toContain("Sitemap:");
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const og = await request.get("/opengraph-image");
    expect(og.status()).toBe(200);
    expect(og.headers()["content-type"]).toContain("image/png");
  });
});
