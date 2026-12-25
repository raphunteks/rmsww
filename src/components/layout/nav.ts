import type { Role } from "@/lib/auth/session";

export type IconName = "dashboard" | "input" | "members" | "staff" | "performance" | "reports" | "audit" | "settings" | "techstack" | "backup" | "profile";
export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: Record<Role, NavGroup[]> = {
  staff: [
    {
      label: "Kerja harian",
      items: [
        { href: "/staff/dashboard", label: "Dashboard", icon: "dashboard" },
        { href: "/staff/members/input", label: "Input Member", icon: "input" },
        { href: "/staff/members", label: "Data Member Saya", icon: "members" },
      ],
    },
    {
      label: "Akun",
      items: [
        { href: "/staff/performance", label: "Performa Saya", icon: "performance" },
        { href: "/staff/profile", label: "Profil Saya", icon: "profile" },
      ],
    },
  ],
  superadmin: [
    {
      label: "Ringkasan",
      items: [
        { href: "/admin/dashboard", label: "Dashboard", icon: "dashboard" },
        { href: "/admin/performance", label: "Performa Staff", icon: "performance" },
        { href: "/admin/reports", label: "Laporan", icon: "reports" },
      ],
    },
    {
      label: "Data",
      items: [
        { href: "/admin/members/input", label: "Input Member", icon: "input" },
        { href: "/admin/members", label: "Semua Data Member", icon: "members" },
        { href: "/admin/staff", label: "Kelola Staff", icon: "staff" },
      ],
    },
    {
      label: "Sistem",
      items: [
        { href: "/admin/audit-logs", label: "Log Audit", icon: "audit" },
        { href: "/admin/backup", label: "Backup", icon: "backup" },
        { href: "/admin/tech-stack", label: "Tech Stack", icon: "techstack" },
        { href: "/admin/settings", label: "Pengaturan", icon: "settings" },
        { href: "/admin/profile", label: "Profil", icon: "profile" },
      ],
    },
  ],
};

/** The most specific nav item matching the current path. */
export function activeHref(path: string, groups: NavGroup[]): string | null {
  let best: string | null = null;
  for (const g of groups)
    for (const i of g.items)
      if ((path === i.href || path.startsWith(`${i.href}/`)) && (!best || i.href.length > best.length)) best = i.href;
  return best;
}
