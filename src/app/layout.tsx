import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/motion/motion-provider";
import { TimezoneSync } from "@/components/timezone-sync";
import { TZ_COOKIE } from "@/lib/timezone";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RMS — Register Referral", template: "%s · RMS" },
  description: "Panel staff dan Superadmin untuk mencatat data member referral.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef1f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0d131c" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);
  const nonce = headerStore.get("x-nonce") ?? undefined;
  const tzCookie = cookieStore.get(TZ_COOKIE)?.value ?? null;
  return (
    <html lang="id" suppressHydrationWarning>
      <body>
        <ThemeProvider nonce={nonce} attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TimezoneSync cookieValue={tzCookie} />
          <MotionProvider>{children}</MotionProvider>
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
