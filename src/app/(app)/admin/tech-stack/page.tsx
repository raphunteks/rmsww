import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { TechStackView } from "@/features/tech-stack/tech-stack-view";

export const metadata: Metadata = { title: "Tech Stack" };

export default async function TechStackPage() {
  await requirePage("superadmin");
  return (
    <>
      <PageHeader
        title="Tech Stack"
        description="Teknologi yang dipakai RMS beserta versinya. Versi dibaca langsung dari package.json saat build."
      />
      <TechStackView />
    </>
  );
}
