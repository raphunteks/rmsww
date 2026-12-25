import Link from "next/link";
import { ArrowRight, ClipboardList, FileSpreadsheet, History, LockKeyhole, ShieldCheck, UsersRound } from "lucide-react";
import { RevealGroup } from "@/components/motion/reveal-group";
import { SplitHeading } from "@/components/motion/split-heading";
import { LedgerDemo } from "./ledger-demo";
import { ZoneClocks } from "./zone-clocks";
import { FlowPath } from "./flow-path";

const STEPS = [
  {
    title: "Staff mengisi data member",
    body: "Satu per satu lewat formulir, atau sampai 500 baris sekaligus dengan menempel teks. Nama penginput terisi otomatis dari akun.",
  },
  {
    title: "Sistem memeriksa saat itu juga",
    body: "UserID dan Referral dirapikan (spasi, huruf besar) lalu dicek di seluruh data. Nomor HP diperiksa formatnya, angka 0 di depan tidak hilang.",
  },
  {
    title: "Tercatat sekali, atau ditolak dengan jelas",
    body: "Pasangan baru langsung tercatat. Yang sudah ada dijawab \"Data sudah terdaftar\" tanpa membuka siapa pemiliknya.",
  },
];

function Brand() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-md">
      <span aria-hidden className="relative grid size-9 place-items-center rounded-md bg-primary font-extrabold text-white dark:text-[#0d131c]">
        R<span className="absolute right-1.5 bottom-1.5 h-1 w-2 rounded-full bg-marker" />
      </span>
      <span className="font-bold">Register Referral</span>
    </Link>
  );
}

function PrimaryCta({ href, label, className = "" }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-12 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-white transition-[transform,background-color] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:bg-primary-hover active:scale-[0.98] dark:text-[#0d131c] ${className}`}
    >
      {label}
      <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
    </Link>
  );
}

export function Landing({ dashboardHref }: { dashboardHref: string | null }) {
  const ctaHref = dashboardHref ?? "/login";
  const ctaLabel = dashboardHref ? "Buka dashboard" : "Masuk ke panel";

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      {/* Garis buku register sebagai latar halaman */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[900px] bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_43px,var(--color-border)_43px,var(--color-border)_44px)] opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-6 hidden w-px bg-marker/50 md:block lg:left-10" />

      <header className="sticky top-0 z-30 border-b border-transparent bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/65">
        <nav aria-label="Utama" className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-3 md:px-10">
          <Brand />
          <div className="hidden items-center gap-7 text-sm font-medium text-muted md:flex">
            <a href="#cara-kerja" className="hover:text-foreground">Cara kerja</a>
            <a href="#fitur" className="hover:text-foreground">Fitur</a>
            <a href="#keamanan" className="hover:text-foreground">Keamanan</a>
          </div>
          <Link
            href={ctaHref}
            className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold transition-colors hover:border-primary hover:text-primary"
          >
            {dashboardHref ? "Dashboard" : "Masuk"}
          </Link>
        </nav>
      </header>

      <main id="konten">
        {/* Hero: teks kiri, produk kanan */}
        <section className="relative mx-auto grid max-w-[1240px] items-center gap-12 px-5 pt-12 pb-20 md:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16 lg:pt-20 lg:pb-28">
          <div className="max-w-xl">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-sm text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-marker" />
              Panel internal untuk tim referral
            </p>
            <SplitHeading as="h1" className="text-4xl leading-[1.05] font-extrabold tracking-tight text-balance md:text-[3.4rem]">
              Setiap referral tercatat sekali. Tidak lebih.
            </SplitHeading>
            <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-muted">
              Register Referral mencegah data member ganda sejak diinput. Staff bekerja cepat, Superadmin melihat seluruh catatan, dan tidak ada pasangan UserID + Referral yang lolos dua kali.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <PrimaryCta href={ctaHref} label={ctaLabel} />
              <a href="#cara-kerja" className="inline-flex min-h-12 items-center rounded-lg px-4 font-semibold text-primary hover:underline">
                Lihat cara kerjanya
              </a>
            </div>
            <p className="mt-6 text-sm text-muted">Akun dibuat oleh Superadmin. Tidak ada pendaftaran publik.</p>
          </div>
          <div className="relative lg:-mr-4">
            <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2rem] bg-primary-soft/70 [mask-image:radial-gradient(closest-side,black,transparent)]" />
            <LedgerDemo />
          </div>
        </section>

        {/* Cara kerja: urutan nyata, maka bernomor */}
        <section id="cara-kerja" className="scroll-mt-20 border-y border-border bg-surface">
          <div className="mx-auto grid max-w-[1240px] gap-12 px-5 py-20 md:px-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-28">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">Dari ketikan ke catatan, dalam satu langkah.</h2>
              <p className="mt-4 max-w-[46ch] text-muted">
                Pemeriksaan keunikan terjadi di server, secara atomik. Dua staff yang menekan simpan bersamaan untuk data yang sama tetap menghasilkan satu catatan.
              </p>
            </div>
            <RevealGroup className="relative">
              <FlowPath />
              <ol className="grid gap-10 md:pl-16">
                {STEPS.map((s, i) => (
                  <li key={s.title} data-reveal className="relative">
                    <span
                      aria-hidden
                      className="mb-3 grid size-10 place-items-center rounded-full border-2 border-marker bg-surface text-sm font-extrabold tnum md:absolute md:top-0 md:-left-16 md:mb-0"
                    >
                      {i + 1}
                    </span>
                    <h3 className="text-xl font-bold">{s.title}</h3>
                    <p className="mt-2 max-w-[60ch] text-muted">{s.body}</p>
                  </li>
                ))}
              </ol>
            </RevealGroup>
          </div>
        </section>

        {/* Fitur: bento asimetris */}
        <section id="fitur" className="scroll-mt-20 mx-auto max-w-[1240px] px-5 py-20 md:px-10 lg:py-28">
          <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight md:text-4xl">Dibuat untuk pekerjaan pencatatan sehari-hari.</h2>
          <RevealGroup className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr]">
            <article data-reveal className="relative overflow-hidden rounded-2xl border border-border bg-surface p-7 lg:row-span-2">
              <ClipboardList className="size-6 text-primary" strokeWidth={1.75} />
              <h3 className="mt-5 text-xl font-bold">Satu pasangan, satu catatan</h3>
              <p className="mt-2 max-w-[44ch] text-muted">
                UserID boleh dipakai dengan Referral lain, Referral boleh dipakai UserID lain. Yang dijaga hanya pasangannya, di seluruh sistem. Data yang dihapus tetap memegang pasangannya.
              </p>
              <div aria-hidden className="mt-8 grid gap-2 font-mono text-[13px]">
                {(
                  [
                    ["USER001", "REF001", "ok"],
                    ["USER001", "REF002", "ok"],
                    ["USER777", "REF001", "ok"],
                    ["user001 ", "ref001", "dup"],
                  ] as const
                ).map(([u, r, st], i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 ${st === "dup" ? "border-danger/30 bg-danger-soft text-danger" : "border-border bg-surface-2"}`}
                  >
                    <span>
                      {u.trim()} <span className="text-muted">+</span> {r}
                    </span>
                    <span className="font-sans text-xs font-bold">{st === "dup" ? "Sudah terdaftar" : "Tercatat"}</span>
                  </div>
                ))}
              </div>
            </article>

            <article data-reveal className="rounded-2xl border border-border bg-surface p-7">
              <FileSpreadsheet className="size-6 text-primary" strokeWidth={1.75} />
              <h3 className="mt-5 text-lg font-bold">Input massal 500 baris</h3>
              <p className="mt-2 text-sm text-muted">Hasil per baris, berurutan. Kirim ulang tidak menggandakan data.</p>
              <div aria-hidden className="mt-6 grid gap-1.5">
                {[92, 64, 78, 40].map((w, i) => (
                  <div key={i} className="h-2 rounded-full bg-surface-2">
                    <div className={`h-2 rounded-full ${i === 3 ? "bg-danger/70" : "bg-primary/70"}`} style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
            </article>

            <article data-reveal className="rounded-2xl border border-border bg-surface p-7">
              <UsersRound className="size-6 text-primary" strokeWidth={1.75} />
              <h3 className="mt-5 text-lg font-bold">Dua peran, batas tegas</h3>
              <p className="mt-2 text-sm text-muted">
                Staff hanya melihat datanya sendiri. Superadmin mengelola akun, memindahkan pemilik data, dan melihat semuanya.
              </p>
            </article>

            <article data-reveal className="rounded-2xl border border-border bg-surface p-7">
              <h3 className="text-lg font-bold">Jam mengikuti perangkat</h3>
              <p className="mt-2 mb-5 text-sm text-muted">Disimpan dalam UTC, ditampilkan sesuai zona tiap pengguna.</p>
              <ZoneClocks />
            </article>

            <article data-reveal className="rounded-2xl border border-border bg-surface p-7">
              <History className="size-6 text-primary" strokeWidth={1.75} />
              <h3 className="mt-5 text-lg font-bold">Log audit permanen</h3>
              <p className="mt-2 text-sm text-muted">Setiap ubah, hapus, pulihkan, pindah pemilik, dan ekspor tercatat dan tidak bisa diedit.</p>
            </article>
          </RevealGroup>
        </section>

        {/* Keamanan: pita gelap */}
        <section id="keamanan" className="scroll-mt-20 bg-[#10233f] text-white dark:bg-[#0a1626]">
          <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-20 md:px-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:py-24">
            <div>
              <ShieldCheck className="size-7 text-marker" strokeWidth={1.75} />
              <h2 className="mt-5 text-3xl font-extrabold tracking-tight md:text-4xl">Dijaga di server, bukan di tampilan.</h2>
              <p className="mt-4 max-w-[48ch] text-white/75">
                Hak akses dicek pada setiap permintaan. Menyembunyikan tombol tidak pernah menjadi satu-satunya pengaman.
              </p>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2">
              {[
                ["Sesi httpOnly", "Kata sandi di-hash dengan scrypt, sesi disimpan di server dan langsung dicabut saat akun dinonaktifkan."],
                ["Tanpa bocor pemilik", "Respons duplikat tidak pernah menyebut siapa yang lebih dulu mencatat."],
                ["Batas percobaan", "Login, reset kata sandi, dan input dibatasi per akun dan per alamat IP."],
                ["Ekspor aman", "CSV dinetralkan dari formula spreadsheet; nomor HP tetap teks di XLSX."],
              ].map(([t, b]) => (
                <li key={t} className="bg-[#10233f] p-6 dark:bg-[#0a1626]">
                  <LockKeyhole className="size-4 text-marker" strokeWidth={2} />
                  <p className="mt-3 font-semibold">{t}</p>
                  <p className="mt-1 text-sm text-white/70">{b}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA akhir */}
        <section className="mx-auto max-w-[1240px] px-5 py-20 md:px-10 lg:py-24">
          <div className="grid items-center gap-8 rounded-2xl border border-border bg-surface p-8 md:grid-cols-[1fr_auto] md:p-12">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">{dashboardHref ? "Sesi Anda masih aktif." : "Sudah punya akun dari Superadmin?"}</h2>
              <p className="mt-2 text-muted">
                {dashboardHref ? "Lanjutkan pekerjaan dari dashboard Anda." : "Masuk dengan email dan kata sandi yang diberikan kepada Anda."}
              </p>
            </div>
            <PrimaryCta href={ctaHref} label={ctaLabel} />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted md:px-10">
          <Brand />
          <p>Referral Management System v1.3</p>
        </div>
      </footer>
    </div>
  );
}
