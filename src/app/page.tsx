import type { Metadata } from "next";
import { getAccess, homeFor } from "@/lib/auth/session";
import { Landing } from "@/features/landing/landing";

export const metadata: Metadata = {
  title: { absolute: "Register Referral — satu pasangan, satu catatan" },
  description: "Panel internal untuk mencatat data member referral tanpa data ganda.",
};

/** Halaman depan publik. Pengguna yang sesinya masih aktif mendapat tombol ke dashboard perannya. */
export default async function Home() {
  const access = await getAccess().catch(() => null);
  return <Landing dashboardHref={access?.isActive ? homeFor(access.role) : null} />;
}
