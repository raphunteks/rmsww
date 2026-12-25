import type { Metadata } from "next";
import { headers } from "next/headers";
import { getAccess, homeFor } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { Landing } from "@/features/landing/landing";
import { FAQ, SITE } from "@/features/landing/content";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  description: SITE.description,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE.name,
    title: SITE.title,
    description: SITE.description,
    locale: "id_ID",
  },
  twitter: { card: "summary_large_image", title: SITE.title, description: SITE.description },
};

/** Halaman depan publik. Pengguna yang sesinya masih aktif mendapat tombol ke dashboard perannya. */
export default async function Home() {
  const [access, h] = await Promise.all([getAccess().catch(() => null), headers()]);
  const nonce = h.get("x-nonce") ?? undefined;
  const url = `${env.appUrl}/`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${url}#website`, url, name: SITE.name, inLanguage: "id-ID", description: SITE.description },
      {
        "@type": "SoftwareApplication",
        "@id": `${url}#app`,
        name: SITE.name,
        alternateName: "RMS",
        url,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "id-ID",
        description: SITE.description,
        featureList: [
          "Keunikan global pasangan UserID dan Referral",
          "Input tunggal dan massal hingga 500 baris",
          "Nomor HP disimpan utuh termasuk angka 0 di depan",
          "Log audit permanen",
          "Ekspor CSV dan XLSX",
          "Tampilan waktu sesuai zona perangkat",
        ],
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Landing dashboardHref={access?.isActive ? homeFor(access.role) : null} />
    </>
  );
}
