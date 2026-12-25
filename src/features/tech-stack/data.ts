import {
  siDatefns,
  siEslint,
  siGsap,
  siLucide,
  siNextdotjs,
  siNodedotjs,
  siRadixui,
  siReact,
  siReacthookform,
  siTailwindcss,
  siTanstack,
  siThreedotjs,
  siTypescript,
  siUpstash,
  siVercel,
  siVitest,
  siZod,
  type SimpleIcon,
} from "simple-icons";
import pkg from "../../../package.json";
import vercel from "../../../vercel.json";

/**
 * Daftar teknologi yang benar-benar dipakai RMS. Versi dibaca langsung dari package.json
 * saat build, jadi halaman tidak bisa melenceng dari dependensi yang terpasang.
 * Logo hanya dari paket simple-icons (CC0); teknologi yang tidak ada di sana tampil
 * sebagai monogram netral.
 */
export interface TechItem {
  name: string;
  version: string;
  description: string;
  url: string;
  icon?: SimpleIcon;
  /** Huruf monogram bila tidak ada logo resmi di simple-icons. */
  monogram?: string;
}

export interface TechGroup {
  id: string;
  title: string;
  items: TechItem[];
}

const dep = pkg.dependencies;
const dev = pkg.devDependencies;

export const DEPLOY_REGION = vercel.regions[0] ?? "sin1";

export const TECH_GROUPS: TechGroup[] = [
  {
    id: "frontend",
    title: "Frontend",
    items: [
      { name: "Next.js", version: dep.next, icon: siNextdotjs, url: "https://nextjs.org", description: "Kerangka utama: App Router, Server Components, Server Actions, dan route API." },
      { name: "React", version: dep.react, icon: siReact, url: "https://react.dev", description: "Lapisan antarmuka untuk semua halaman, form, tabel, dan dialog." },
      { name: "TypeScript", version: dev.typescript, icon: siTypescript, url: "https://www.typescriptlang.org", description: "Seluruh kode ditulis dengan mode strict agar kesalahan tipe tertangkap sebelum rilis." },
      { name: "Tailwind CSS", version: dev.tailwindcss, icon: siTailwindcss, url: "https://tailwindcss.com", description: "Styling berbasis token tema terang dan krem, tanpa file CSS per komponen." },
      { name: "Radix UI", version: dep["radix-ui"], icon: siRadixui, url: "https://www.radix-ui.com", description: "Primitif aksesibel untuk dialog, menu dropdown, dan panel navigasi seluler." },
      { name: "Lucide", version: dep["lucide-react"], icon: siLucide, url: "https://lucide.dev", description: "Ikon sidebar, tombol aksi, dan indikator status." },
      { name: "TanStack Table", version: dep["@tanstack/react-table"], icon: siTanstack, url: "https://tanstack.com/table", description: "Tabel data member: kolom, urutan, dan pilihan baris untuk aksi massal." },
      { name: "React Hook Form", version: dep["react-hook-form"], icon: siReacthookform, url: "https://react-hook-form.com", description: "Pengelolaan form input member, staff, profil, dan pengaturan." },
      { name: "Zod", version: dep.zod, icon: siZod, url: "https://zod.dev", description: "Skema validasi yang sama di form dan di server untuk setiap input." },
      { name: "Recharts", version: dep.recharts, monogram: "Rc", url: "https://recharts.org", description: "Grafik tren pendaftaran member di dashboard." },
      { name: "Sonner", version: dep.sonner, monogram: "So", url: "https://sonner.emilkowal.ski", description: "Notifikasi toast setelah simpan, ubah, atau hapus data." },
      { name: "next-themes", version: dep["next-themes"], monogram: "nt", url: "https://github.com/pacocoursey/next-themes", description: "Pergantian tema terang dan krem tanpa kedipan saat halaman dimuat." },
      { name: "date-fns", version: dep["date-fns"], icon: siDatefns, url: "https://date-fns.org", description: "Format tanggal Indonesia dan perhitungan zona waktu lewat @date-fns/tz." },
    ],
  },
  {
    id: "animasi",
    title: "Animasi & Visual",
    items: [
      { name: "GSAP", version: dep.gsap, icon: siGsap, url: "https://gsap.com", description: "Animasi halaman depan dengan ScrollTrigger, SplitText, dan DrawSVG, serta ticker bersama." },
      { name: "Motion", version: dep.motion, monogram: "Mo", url: "https://motion.dev", description: "Transisi komponen (Framer Motion): hero, FAQ, dan alur input referral." },
      { name: "Three.js", version: dep.three, icon: siThreedotjs, url: "https://threejs.org", description: "Adegan lembar register di panel masuk, satu draw call dan berhenti saat tidak terlihat." },
    ],
  },
  {
    id: "backend",
    title: "Backend & Data",
    items: [
      { name: "Upstash Redis", version: dep["@upstash/redis"], icon: siUpstash, url: "https://upstash.com/docs/redis", description: "Penyimpanan utama: akun, sesi, data member, audit, dan rate limit." },
      { name: "Node.js", version: pkg.engines.node, icon: siNodedotjs, url: "https://nodejs.org", description: "Runtime server untuk Server Actions, route API, dan ekspor laporan." },
      { name: "ExcelJS", version: dep.exceljs, monogram: "Ex", url: "https://github.com/exceljs/exceljs", description: "Ekspor laporan member ke file Excel (.xlsx) hingga 100.000 baris." },
    ],
  },
  {
    id: "keamanan",
    title: "Keamanan",
    items: [
      { name: "Node.js crypto scrypt", version: pkg.engines.node, icon: siNodedotjs, url: "https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback", description: "Hash kata sandi dengan salt acak dan perbandingan waktu-konstan." },
      { name: "Upstash Ratelimit", version: dep["@upstash/ratelimit"], icon: siUpstash, url: "https://upstash.com/docs/redis/sdks/ratelimit-ts/overview", description: "Batas percobaan sliding window untuk login, ganti kata sandi, dan input referral." },
    ],
  },
  {
    id: "pengujian",
    title: "Pengujian & Kualitas",
    items: [
      { name: "Vitest", version: dev.vitest, icon: siVitest, url: "https://vitest.dev", description: "Tes unit dan tes integrasi Redis untuk logika server." },
      { name: "Playwright", version: dev["@playwright/test"], monogram: "Pw", url: "https://playwright.dev", description: "Tes end-to-end alur masuk, kelola staff, dan penjagaan halaman per peran." },
      { name: "axe-core", version: dev["@axe-core/playwright"], monogram: "ax", url: "https://github.com/dequelabs/axe-core", description: "Pemeriksaan aksesibilitas otomatis di dalam tes Playwright." },
      { name: "ESLint", version: dev.eslint, icon: siEslint, url: "https://eslint.org", description: "Lint kode dengan aturan eslint-config-next sebelum setiap rilis." },
    ],
  },
  {
    id: "deploy",
    title: "Deploy & Infrastruktur",
    items: [
      { name: "Vercel", version: `Region ${DEPLOY_REGION}`, icon: siVercel, url: "https://vercel.com", description: "Hosting dan build otomatis, fungsi server di region Singapura dekat pengguna." },
      { name: "Upstash", version: "Serverless", icon: siUpstash, url: "https://upstash.com", description: "Redis terkelola lewat REST, cocok untuk fungsi serverless tanpa koneksi tetap." },
    ],
  },
];
