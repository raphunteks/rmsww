import { RoleLayout } from "@/components/layout/role-layout";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <RoleLayout role="staff">{children}</RoleLayout>;
}
