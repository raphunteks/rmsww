import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ClipboardPaste,
  Clock3,
  FileDown,
  History,
  LineChart,
  ListChecks,
  Repeat2,
  UserCog,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { HeroCopy, HeroItem, HeroMark } from "./hero-intro";
import { ReadingProgress, RevealWords, Rise, ScrollRail } from "./scroll-fx";
import { Stages } from "./stages";
import { Faq } from "./faq";
import { ZoneClocks } from "./zone-clocks";
import { FAQ } from "./content";

const RULES = [
  ["Satu pasangan, satu catatan", "Pasangan UserID + Referral hanya bisa tercatat sekali di seluruh sistem, siapa pun staff yang menginput."],
  ["Bagian pasangan boleh dipakai ulang", "UserID yang sama boleh dicatat dengan Referral lain, dan Referral yang sama boleh dipakai UserID lain."],
  ["Nomor HP tetap utuh", "Disimpan sebagai teks apa adanya. Angka 0 di depan tidak hilang, dan nomor yang sama boleh muncul di banyak data."],
  ["Hapus tidak membebaskan pasangan", "Data yang dihapus tetap memegang pasangannya, sehingga tidak bisa diinput ulang diam-diam. Superadmin bisa memulihkannya."],
  ["Penginput tidak bisa diganti", "\"Diinput oleh\" terkunci selamanya. Yang bisa dipindah hanya pemilik data, dan hanya oleh Superadmin."],
] as const;

const MODULES = [
  [ClipboardPaste, "Input tunggal & massal", "Sampai 500 baris per kiriman"],
  [ListChecks, "Pratinjau sebelum kirim", "Baris kembar ditandai lebih dulu"],
  [Repeat2, "Kirim ulang aman", "Tidak menggandakan data"],
  [FileDown, "Ekspor CSV & XLSX", "Aman dari formula spreadsheet"],
  [LineChart, "Laporan & tren harian", "Per staff dan per periode"],
  [UserCog, "Kelola akun staff", "Peran, status, reset kata sandi"],
  [History, "Log audit permanen", "Tidak bisa diubah atau dihapus"],
  [Clock3, "Waktu sesuai perangkat", "Disimpan UTC, tampil lokal"],
] as const;

function Brand() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-md">
      <span aria-hidden className="relative grid size-9 place-items-center rounded-[10px] bg-primary font-extrabold text-white">
        R<span className="absolute right-1.5 bottom-1.5 h-1 w-2 rounded-full bg-marker" />
      </span>
      <span className="font-bold tracking-tight">Register Referral</span>
    </Link>
  );
}

function Cta({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 font-semibold text-white transition-[transform,background-color] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:bg-primary-hover active:scale-[0.98] ${className}`}
    >
      {children}
      <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
    </Link>
  );
}

export function Landing({ dashboardHref }: { dashboardHref: string | null }) {
  const ctaHref = dashboardHref ?? "/login";
  const ctaLabel = dashboardHref ? "Buka dashboard" : "Masuk ke panel";

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <a href="#konten" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">
        Langsung ke konten
      </a>
      <ScrollRail />

      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <nav aria-label="Navigasi utama" className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-3 md:px-10">
          <Brand />
          <div className="hidden items-center gap-8 text-sm font-medium text-muted lg:flex">
            <a href="#cara-kerja" className="hover:text-foreground">Cara kerja</a>
            <a href="#aturan" className="hover:text-foreground">Aturan data</a>
            <a href="#fitur" className="hover:text-foreground">Fitur</a>
            <a href="#tanya-jawab" className="hover:text-foreground">Tanya jawab</a>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Link href={ctaHref} className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover">
              {dashboardHref ? "Dashboard" : "Masuk"}
            </Link>
          </div>
        </nav>
        <ReadingProgress />
      </header>

      <main id="konten">
        {/* 1. Hero */}
        <section className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 pt-10 pb-16 md:px-10 md:py-16 lg:min-h-[calc(100dvh-4.5rem)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-14 lg:py-20">
          <HeroCopy>
            <HeroItem>
              <h1 className="text-[clamp(2.5rem,5.2vw,4.25rem)] leading-[1] font-extrabold tracking-[-0.035em] text-balance">
                Setiap referral tercatat sekali. Tidak lebih.
              </h1>
            </HeroItem>
            <HeroItem>
              <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-muted md:mt-7 md:text-xl">
                Panel internal untuk tim referral. Data member yang kembar tertahan sejak diketik, staff bekerja cepat, dan Superadmin melihat seluruh catatan.
              </p>
            </HeroItem>
            <HeroItem className="mt-8 flex flex-wrap md:mt-10 items-center gap-x-7 gap-y-4">
              <Cta href={ctaHref}>{ctaLabel}</Cta>
              <a href="#cara-kerja" className="group inline-flex min-h-11 items-center gap-1.5 font-semibold underline decoration-border-strong decoration-2 underline-offset-8 hover:decoration-primary">
                Lihat alurnya
                <ChevronDown aria-hidden className="size-4 transition-transform group-hover:translate-y-0.5" />
              </a>
            </HeroItem>
            <HeroItem>
              <dl className="mt-10 grid max-w-xl md:mt-12 grid-cols-3 gap-6 border-t border-border pt-6 text-sm">
                <div>
                  <dt className="text-muted">Per kiriman</dt>
                  <dd className="mt-1 font-semibold">500 baris</dd>
                </div>
                <div>
                  <dt className="text-muted">Peran</dt>
                  <dd className="mt-1 font-semibold">Superadmin & Staff</dd>
                </div>
                <div>
                  <dt className="text-muted">Waktu</dt>
                  <dd className="mt-1 font-semibold">Zona perangkat</dd>
                </div>
              </dl>
            </HeroItem>
          </HeroCopy>
          <HeroMark />
        </section>

        {/* 2. Cara kerja: judul lalu tahapan yang di-pin */}
        <section id="cara-kerja" className="scroll-mt-16 border-t border-border">
          <div className="mx-auto max-w-[1240px] px-5 pt-24 pb-16 md:px-10 lg:pt-32">
            <RevealWords text="Ikuti satu data dari ketikan sampai tercatat." className="max-w-[16ch] text-[clamp(2.2rem,5vw,4rem)] leading-[1.02] font-extrabold tracking-[-0.03em]" />
            <p className="mt-6 max-w-[54ch] text-lg text-muted">
              Empat tahap yang dijalankan sistem setiap kali staff menekan simpan. Tidak ada yang bergantung pada ketelitian mata manusia.
            </p>
          </div>
          <Stages />
        </section>

        {/* 3. Aturan data */}
        <section id="aturan" className="scroll-mt-16 mx-auto max-w-[1240px] px-5 py-24 md:px-10 lg:py-32">
          <RevealWords text="Lima aturan yang dijaga sistem, bukan diingat staff." className="max-w-[18ch] text-[clamp(2.2rem,5vw,4rem)] leading-[1.02] font-extrabold tracking-[-0.03em]" />
          <div className="mt-16 grid gap-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-20">
            <Rise>
              <ol className="divide-y divide-border border-y border-border">
                {RULES.map(([t, b]) => (
                  <li key={t} data-rise className="grid grid-cols-[2rem_1fr] gap-4 py-7">
                    <span aria-hidden className="mt-3 h-[3px] w-5 rounded-full bg-marker" />
                    <div>
                      <h3 className="text-lg font-bold">{t}</h3>
                      <p className="mt-1.5 max-w-[56ch] text-muted">{b}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Rise>
            <div className="lg:sticky lg:top-28 lg:self-start">
              <Rise>
                <div data-rise className="rounded-[1.75rem] border border-border bg-surface p-7 shadow-[0_30px_60px_-40px_rgba(16,35,63,0.4)]">
                  <div className="flex items-baseline justify-between border-b border-border pb-5">
                    <p className="font-semibold">Ikut cek keunikan?</p>
                    <p className="text-sm text-muted">per data member</p>
                  </div>
                  <table className="mt-2 w-full text-left">
                    <caption className="sr-only">Kolom yang ikut pemeriksaan keunikan</caption>
                    <tbody className="divide-y divide-border">
                      {[
                        ["UserID", "Ya, bersama Referral", true],
                        ["Referral", "Ya, bersama UserID", true],
                        ["Nomor HP", "Tidak, boleh sama", false],
                        ["Diinput oleh", "Tidak, terkunci", false],
                      ].map(([k, v, y]) => (
                        <tr key={String(k)}>
                          <th scope="row" className="py-4 font-semibold">{k}</th>
                          <td className={`py-4 text-right text-sm font-semibold ${y ? "text-success" : "text-muted"}`}>{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-6 flex items-end gap-4 rounded-2xl bg-surface-2 p-5">
                    <span className="text-6xl leading-none font-extrabold tracking-tight text-primary">1</span>
                    <p className="pb-1 text-sm text-muted">catatan aktif atau terhapus untuk setiap pasangan, selamanya.</p>
                  </div>
                </div>
              </Rise>
            </div>
          </div>
        </section>

        {/* 4. Fitur */}
        <section id="fitur" className="scroll-mt-16 border-y border-border bg-surface">
          <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-10 lg:py-32">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end">
              <RevealWords text="Semua yang dibutuhkan tim pencatat, dalam satu panel." className="max-w-[17ch] text-[clamp(2.2rem,5vw,4rem)] leading-[1.02] font-extrabold tracking-[-0.03em]" />
              <p className="max-w-[46ch] text-lg text-muted">Staff fokus menginput, Superadmin fokus memeriksa. Panel ringan di desktop maupun ponsel.</p>
            </div>
            <Rise className="mt-16 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" stagger={0.05}>
              <ul className="grid gap-px overflow-hidden rounded-[1.75rem] border border-border bg-border sm:grid-cols-2">
                {MODULES.map(([Icon, t, d]) => (
                  <li key={t} data-rise className="flex items-start gap-4 bg-surface p-6 transition-colors hover:bg-surface-2">
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                      <Icon className="size-[18px]" strokeWidth={2} />
                    </span>
                    <span>
                      <span className="block font-semibold">{t}</span>
                      <span className="mt-0.5 block text-sm text-muted">{d}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div data-rise className="flex flex-col rounded-[1.75rem] border border-border bg-background p-7">
                <h3 className="text-xl font-bold">Satu data, tiga zona waktu</h3>
                <p className="mt-2 text-muted">Data disimpan dalam UTC. Setiap pengguna melihat jam perangkatnya sendiri.</p>
                <div className="mt-auto pt-8">
                  <ZoneClocks />
                </div>
              </div>
            </Rise>
          </div>
        </section>

        {/* 5. Tanya jawab */}
        <section id="tanya-jawab" className="scroll-mt-16 mx-auto grid max-w-[1240px] gap-12 px-5 py-24 md:px-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-32">
          <div>
            <RevealWords text="Yang sering ditanyakan." className="text-[clamp(2.2rem,5vw,4rem)] leading-[1.02] font-extrabold tracking-[-0.03em]" />
            <p className="mt-5 max-w-[40ch] text-muted">Jawaban singkat soal akun, data kembar, dan zona waktu.</p>
          </div>
          <Rise stagger={0.06}>
            <Faq items={FAQ} />
          </Rise>
        </section>

        {/* 6. Ajakan akhir */}
        <section className="bg-[#0d1d33] text-white">
          <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-24 md:px-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:py-32">
            <div>
              <RevealWords
                as="h2"
                text={dashboardHref ? "Sesi Anda masih aktif." : "Satu data, satu catatan, mulai hari ini."}
                className="max-w-[16ch] text-[clamp(2.4rem,6vw,4.75rem)] leading-[1] font-extrabold tracking-[-0.035em]"
              />
              <p className="mt-6 max-w-[48ch] text-lg text-white/72">
                {dashboardHref ? "Lanjutkan pekerjaan dari dashboard Anda." : "Masuk dengan akun yang diberikan Superadmin. Tidak ada pendaftaran publik."}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href={ctaHref}
                className="group inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 font-semibold text-[#0d1d33] transition-transform duration-300 active:scale-[0.98]"
              >
                {ctaLabel}
                <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              {!dashboardHref && (
                <Link href="/reset-password" className="inline-flex min-h-12 items-center rounded-xl border border-white/25 px-6 font-semibold text-white hover:border-white/60">
                  Lupa kata sandi
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="relative overflow-hidden border-t border-border">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 pt-16 pb-10 md:grid-cols-[1.4fr_1fr_1fr] md:px-10">
          <div>
            <Brand />
            <p className="mt-4 max-w-[36ch] text-sm text-muted">Referral Management System. Panel internal pencatatan data member referral.</p>
          </div>
          <nav aria-label="Panel">
            <p className="text-sm font-semibold">Panel</p>
            <ul className="mt-3 grid gap-2 text-sm text-muted">
              <li><Link href="/login" className="hover:text-foreground">Masuk</Link></li>
              <li><Link href="/reset-password" className="hover:text-foreground">Lupa kata sandi</Link></li>
            </ul>
          </nav>
          <nav aria-label="Halaman ini">
            <p className="text-sm font-semibold">Halaman ini</p>
            <ul className="mt-3 grid gap-2 text-sm text-muted">
              <li><a href="#cara-kerja" className="hover:text-foreground">Cara kerja</a></li>
              <li><a href="#aturan" className="hover:text-foreground">Aturan data</a></li>
              <li><a href="#fitur" className="hover:text-foreground">Fitur</a></li>
              <li><a href="#tanya-jawab" className="hover:text-foreground">Tanya jawab</a></li>
            </ul>
          </nav>
        </div>
        <div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-3 border-t border-border px-5 py-4 text-xs text-muted md:px-10">
          <p>
            <a
              href="https://www.dentsweb.my.id/"
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex min-h-11 items-center gap-1 rounded-sm font-medium text-muted underline decoration-border-strong decoration-1 underline-offset-4 transition-colors hover:text-foreground hover:decoration-primary focus-visible:text-foreground focus-visible:decoration-primary"
            >
              © 2026 Referral Managements Systems by DentsWeb
              <span className="sr-only"> (membuka tab baru)</span>
              <ArrowUpRight aria-hidden className="size-3.5 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
          </p>
        </div>
        <p
          aria-hidden
          className="pointer-events-none -mb-[0.22em] px-3 text-center text-[clamp(4rem,19vw,17rem)] leading-none font-extrabold tracking-[-0.05em] text-transparent select-none [-webkit-text-stroke:1.5px_var(--color-border-strong)]"
        >
          REGISTER
        </p>
      </footer>
    </div>
  );
}
