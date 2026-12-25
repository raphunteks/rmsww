import { RegisterSheets } from "@/components/motion/register-sheets";
import { SplitHeading } from "@/components/motion/split-heading";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-primary px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between dark:bg-[#10233f]">
        {/* Ruled lines of a register book (static fallback layer) */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_43px,rgba(255,255,255,0.06)_43px,rgba(255,255,255,0.06)_44px)]" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-6 w-px bg-marker/60" />
        <div aria-hidden className="absolute top-[7%] right-[-6%] h-[31%] w-[64%]">
          <RegisterSheets />
        </div>
        <div className="relative flex items-center gap-3">
          <span aria-hidden className="grid size-10 place-items-center rounded-md bg-white/10 text-lg font-extrabold">R</span>
          <span className="text-lg font-bold">Register Referral</span>
        </div>
        <div className="relative max-w-sm">
          <SplitHeading className="text-[2.15rem] leading-[1.15] font-bold">
            Satu pasangan UserID dan Referral, satu catatan.
          </SplitHeading>
          <p className="mt-4 text-white/75">
            Setiap data member yang Anda input langsung diperiksa. Yang sudah terdaftar tidak akan tercatat dua kali.
          </p>
        </div>
        <p className="relative text-sm text-white/60">Waktu ditampilkan dalam WITA (Asia/Makassar).</p>
      </aside>
      <div className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <span aria-hidden className="relative grid size-9 place-items-center rounded-md bg-primary font-extrabold text-white dark:text-[#0d131c]">
              R<span className="absolute right-1.5 bottom-1.5 h-1 w-2 rounded-full bg-marker" />
            </span>
            <span className="font-bold">Register Referral</span>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
