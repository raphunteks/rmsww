import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/motion/motion-provider";
import { TimezoneSync } from "@/components/timezone-sync";
import { TZ_COOKIE } from "@/lib/timezone";
import { env } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  applicationName: "Register Referral",
  title: { default: "Register Referral", template: "%s · Register Referral" },
  description: "Panel staff dan Superadmin untuk mencatat data member referral.",
  // Panel dan halaman akun tidak diindeks; halaman depan membuka indeks sendiri.
  robots: { index: false, follow: false },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#eef1f4",
  colorScheme: "light",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);
  const nonce = headerStore.get("x-nonce") ?? undefined;
  const tzCookie = cookieStore.get(TZ_COOKIE)?.value ?? null;
  return (
    <html lang="id" suppressHydrationWarning>
      <body>
        <ThemeProvider nonce={nonce} attribute="class" themes={["light", "cream"]} defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <TimezoneSync cookieValue={tzCookie} />
          <MotionProvider>{children}</MotionProvider>
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
