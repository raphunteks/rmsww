import { cookies } from "next/headers";
import { requirePage, type Role } from "@/lib/auth/session";
import { AppShell } from "./app-shell";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export async function RoleLayout({ role, children }: { role: Role; children: React.ReactNode }) {
  const { access } = await requirePage(role);
  const [tz, cookieStore] = await Promise.all([getViewerTimeZone(), cookies()]);
  return (
    <AppShell
      role={access.role}
      name={access.fullName}
      email={access.email}
      timezone={tz}
      initialCollapsed={cookieStore.get("rms_sidebar")?.value === "1"}
    >
      {children}
    </AppShell>
  );
}
