"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Dialog as D } from "radix-ui";
import {
  BarChart3, ClipboardList, FileText, Gauge, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen,
  PenLine, ScrollText, Settings, Sun, User, Users, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { NAV, activeHref, type IconName } from "./nav";
import type { Role } from "@/lib/auth/session";
import { tzLabel } from "@/lib/format";

const ICONS: Record<IconName, React.ComponentType<{ className?: string }>> = {
  dashboard: Gauge,
  input: PenLine,
  members: ClipboardList,
  staff: Users,
  performance: BarChart3,
  reports: FileText,
  audit: ScrollText,
  settings: Settings,
  profile: User,
};

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex h-16 items-center gap-2.5 px-4">
      <span aria-hidden className="relative grid size-9 shrink-0 place-items-center rounded-md bg-primary text-base font-extrabold text-white dark:text-[#0d131c]">
        R<span className="absolute right-1.5 bottom-1.5 h-1 w-2 rounded-full bg-marker" />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[15px] font-bold">RMS</span>
          <span className="block text-xs text-muted">Register Referral</span>
        </span>
      )}
    </div>
  );
}

function NavList({ role, compact, onNavigate }: { role: Role; compact?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const groups = NAV[role];
  const current = activeHref(path, groups);
  return (
    <nav aria-label="Navigasi utama" className="grid gap-5 px-3 py-2">
      {groups.map((g) => (
        <div key={g.label} className="grid gap-0.5">
          {compact ? <div className="mx-2 mb-1 h-px bg-border" /> : <p className="px-2.5 pb-1 text-xs font-medium text-muted">{g.label}</p>}
          {g.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = current === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={compact ? item.label : undefined}
                className={cn(
                  "relative flex min-h-11 items-center gap-3 rounded-md px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground",
                  active && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary",
                  compact && "justify-center px-0",
                )}
              >
                {active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-marker" />}
                <Icon className="size-[18px] shrink-0" />
                {compact ? <span className="sr-only">{item.label}</span> : item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function DeviceClock({ tz }: { tz: string }) {
  const [now, setNow] = React.useState<string | null>(null);
  React.useEffect(() => {
    const fmt = new Intl.DateTimeFormat("id-ID", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    const tick = () => setNow(fmt.format(new Date()));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [tz]);
  const label = tzLabel(tz);
  return (
    <p className="hidden text-sm text-muted tnum md:block" aria-live="off">
      {now ?? "\u00a0"} <span className="font-semibold text-foreground">{label}</span>
    </p>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // true on the client, false during SSR — avoids a hydration mismatch without setState-in-effect.
  const mounted = React.useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button variant="ghost" size="icon" aria-label={dark ? "Gunakan tema terang" : "Gunakan tema gelap"} onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

export function AppShell({
  role,
  name,
  email,
  timezone,
  initialCollapsed,
  children,
}: {
  role: Role;
  name: string;
  email: string;
  timezone: string;
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = React.useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const signoutRef = React.useRef<HTMLFormElement>(null);
  const base = role === "superadmin" ? "/admin" : "/staff";

  const toggle = () => {
    setCollapsed((c) => {
      document.cookie = `rms_sidebar=${c ? "0" : "1"}; path=/; max-age=31536000; samesite=lax`;
      return !c;
    });
  };

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#konten" className="sr-only z-50 rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Lewati ke konten
      </a>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex",
          collapsed ? "w-[76px]" : "w-[248px]",
        )}
      >
        <Brand compact={collapsed} />
        <div className="flex-1 overflow-y-auto">
          <NavList role={role} compact={collapsed} />
        </div>
        <div className="border-t border-border p-3">
          <Button variant="ghost" className={cn("w-full justify-start text-muted", collapsed && "justify-center px-0")} onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && "Ciutkan"}
          </Button>
        </div>
      </aside>

      <D.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-black/45 lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 flex w-[284px] max-w-[85vw] flex-col bg-surface shadow-xl data-[state=open]:animate-in data-[state=open]:slide-in-from-left lg:hidden">
            <D.Title className="sr-only">Menu navigasi</D.Title>
            <D.Description className="sr-only">Pilih halaman</D.Description>
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <D.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Tutup menu">
                  <X />
                </Button>
              </D.Close>
            </div>
            <div className="flex-1 overflow-y-auto">
              <NavList role={role} onNavigate={() => setMobileOpen(false)} />
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Buka menu" onClick={() => setMobileOpen(true)}>
            <Menu />
          </Button>
          <DeviceClock tz={timezone} />
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <Dropdown>
              <DropdownTrigger asChild>
                <Button variant="ghost" className="h-11 gap-2.5 px-2" aria-label="Menu akun">
                  <span aria-hidden className="grid size-8 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                    {(name || email).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-40 truncate text-left text-sm sm:block">
                    <span className="block truncate font-semibold">{name || email}</span>
                    <span className="block text-xs font-normal text-muted">{role === "superadmin" ? "Superadmin" : "Staff"}</span>
                  </span>
                </Button>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownLabel>{email}</DropdownLabel>
                <DropdownItem asChild>
                  <Link href={`${base}/profile`}>
                    <User /> Profil
                  </Link>
                </DropdownItem>
                <DropdownSeparator />
                {/* Form logout berada di luar menu: menu Radix melepas isinya dari DOM saat ditutup,
                    sehingga form di dalamnya batal terkirim. */}
                <DropdownItem tone="danger" onSelect={() => signoutRef.current?.requestSubmit()}>
                  <LogOut /> Keluar
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
            <form ref={signoutRef} action="/auth/signout" method="post" className="hidden" aria-hidden />
          </div>
        </header>
        <main id="konten" className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

