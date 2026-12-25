import { cookies } from "next/headers";
import { requirePage, type Role } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { AppShell } from "./app-shell";

export async function RoleLayout({ role, children }: { role: Role; children: React.ReactNode }) {
  const { access, supabase } = await requirePage(role);
  const [settings, cookieStore] = await Promise.all([getSettings(supabase), cookies()]);
  return (
    <AppShell
      role={access.role}
      name={access.fullName}
      email={access.email}
      timezone={settings.timezone}
      initialCollapsed={cookieStore.get("rms_sidebar")?.value === "1"}
    >
      {children}
    </AppShell>
  );
}
