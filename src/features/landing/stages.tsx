"use client";
import { useRef, useState } from "react";
import { gsap, useGSAP, ScrollTrigger } from "@/lib/motion/gsap";
import { cn } from "@/lib/utils";

interface Stage {
  label: string;
  display: string;
  mono?: boolean;
  title: string;
  body: string;
  card: React.ReactNode;
}

function Field({ label, value, mark }: { label: string; value: string; mark?: boolean }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted">{label}</span>
      <span className="rounded-lg border border-border bg-surface-2 px-3 py-2.5 font-mono text-sm">
        {mark ? (
          <>
            <span className="rounded-sm bg-marker-soft px-0.5 font-bold">0</span>
            {value.slice(1)}
          </>
        ) : (
          value
        )}
      </span>
    </div>
  );
}

const STAGES: Stage[] = [
  {
    label: "Input staff",
    display: "USER0417",
    mono: true,
    title: "Staff mengetik data, nama penginput terisi sendiri.",
    body: "Satu per satu lewat formulir, atau sampai 500 baris sekaligus dengan menempel teks. Kolom \"Diinput oleh\" diambil dari akun yang sedang masuk dan tidak bisa diubah.",
    card: (
      <div className="grid gap-3">
        <Field label="UserID" value="USER0417" />
        <Field label="Nomor HP" value="081355902114" mark />
        <Field label="Referral" value="MKS-ANDI" />
        <Field label="Diinput oleh" value="Rini Wulandari" />
      </div>
    ),
  },
  {
    label: "Dirapikan",
    display: "Aa → AA",
    mono: true,
    title: "Spasi dan huruf kecil tidak bisa menyelundupkan data kembar.",
    body: "Sebelum dicek, UserID dan Referral dirapikan: spasi di tepi dibuang, spasi ganda diciutkan, huruf dijadikan kapital. Karakter mirip dari alfabet lain ditolak.",
    card: (
      <div className="grid gap-4 font-mono text-sm">
        {[
          ["  user0417 ", "USER0417"],
          ["mks-andi", "MKS-ANDI"],
          ["MKS  ANDI", "MKS ANDI"],
        ].map(([a, b]) => (
          <div key={a} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <span className="truncate rounded-lg border border-dashed border-border-strong px-3 py-2.5 whitespace-pre text-muted">{a}</span>
            <span aria-hidden className="text-marker">→</span>
            <span className="rounded-lg border border-border bg-surface-2 px-3 py-2.5 font-bold">{b}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    label: "Dicek",
    display: "Ditolak",
    title: "Pasangan yang sudah ada ditolak tanpa membuka pemiliknya.",
    body: "Pemeriksaan berjalan atomik di server. Dua staff yang menekan simpan bersamaan untuk data yang sama tetap menghasilkan satu catatan, dan yang kalah hanya membaca \"Data sudah terdaftar.\"",
    card: (
      <div className="grid gap-4">
        <div className="relative overflow-hidden rounded-xl border border-danger/30 bg-danger-soft px-4 py-5">
          <p className="font-semibold text-danger">Data sudah terdaftar.</p>
          <p className="mt-1 text-sm text-muted">USER0417 + MKS-ANDI</p>
          <span className="mt-3 inline-block -rotate-6 rounded-sm border-2 border-danger px-2 py-0.5 text-xs font-extrabold text-danger sm:absolute sm:top-1/2 sm:right-4 sm:mt-0 sm:-translate-y-1/2">
            SUDAH TERDAFTAR
          </span>
        </div>
        <p className="text-sm text-muted">Tidak ada nama, email, atau ID pemilik di respons. Staff lain tidak bisa menebak siapa yang mencatat lebih dulu.</p>
      </div>
    ),
  },
  {
    label: "Tercatat",
    display: "Tercatat",
    title: "Pasangan baru tercatat sekali, lengkap dengan jejak audit.",
    body: "Setiap ubah, hapus, pulihkan, pindah pemilik, dan ekspor masuk ke log audit yang tidak bisa diedit siapa pun, termasuk Superadmin.",
    card: (
      <ul className="grid gap-2.5 text-sm">
        {[
          ["referral.created", "Rini Wulandari"],
          ["referral.transferred", "Superadmin"],
          ["export.report", "Superadmin"],
        ].map(([a, b]) => (
          <li key={a} className="flex items-center justify-between gap-3 rounded-lg border border-white/12 bg-white/6 px-3.5 py-3">
            <span className="font-mono text-[13px] text-white">{a}</span>
            <span className="text-white/65">{b}</span>
          </li>
        ))}
      </ul>
    ),
  },
];

/**
 * Bagian "Cara kerja": di desktop di-pin dan berganti tahap mengikuti scroll (GSAP ScrollTrigger,
 * scrub). Tahap terakhir menggelapkan latar. Di mobile (< 1024px) tahapan bertumpuk, tetapi
 * masing-masing masuk dengan scrub: teks besar bergeser dan membesar, judul dan isi naik, kartu
 * miring lalu rebah, latar tahap terakhir terbuka lewat clip-path, dan bar kecil yang menempel
 * di bawah header menunjukkan "Tahap n/4". Dengan reduced-motion semuanya statis dan terlihat.
 */
export function Stages() {
  const ref = useRef<HTMLElement>(null);
  const stRef = useRef<ScrollTrigger | null>(null);
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [mobileStage, setMobileStage] = useState(0);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        setPinned(true);
        stRef.current = ScrollTrigger.create({
          trigger: ref.current,
          start: "top top",
          end: () => `+=${window.innerHeight * 3}`,
          pin: true,
          scrub: true,
          onUpdate: (self) => {
            const i = Math.min(STAGES.length - 1, Math.floor(self.progress * STAGES.length));
            if (i !== activeRef.current) {
              activeRef.current = i;
              setActive(i);
            }
          },
        });
        return () => {
          stRef.current = null;
          setPinned(false);
        };
      });
      mm.add("(max-width: 1023px) and (prefers-reduced-motion: no-preference)", () => {
        const root = ref.current;
        if (!root) return;
        const list = root.querySelector("ol");
        const bar = root.querySelector<HTMLElement>("[data-stage-bar]");
        const fills = gsap.utils.toArray<HTMLElement>("[data-stage-fill]", root);
        const items = gsap.utils.toArray<HTMLElement>("[data-stage]", root);

        // Bar kemajuan kecil: muncul hanya saat daftar tahapan ada di layar.
        if (bar && list) {
          gsap.set(bar, { autoAlpha: 0, y: -8 });
          ScrollTrigger.create({
            trigger: list,
            start: "top 70%",
            end: "bottom 35%",
            onToggle: (self) =>
              gsap.to(bar, { autoAlpha: self.isActive ? 1 : 0, y: self.isActive ? 0 : -8, duration: 0.35, ease: "expo.out", overwrite: true }),
          });
        }

        items.forEach((li, i) => {
          const fill = fills[i];
          if (fill) {
            gsap.fromTo(
              fill,
              { scaleX: 0 },
              { scaleX: 1, ease: "none", scrollTrigger: { trigger: li, start: "top 70%", end: "bottom 70%", scrub: 0.3 } },
            );
          }
          ScrollTrigger.create({
            trigger: li,
            start: "top 55%",
            end: "bottom 55%",
            onToggle: (self) => {
              if (self.isActive) setMobileStage(i);
            },
          });

          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: li, start: "top 92%", end: "top 30%", scrub: 0.5 },
          });
          const display = li.querySelector("[data-stage-display]");
          const copy = li.querySelectorAll("[data-stage-copy]");
          const card = li.querySelector("[data-stage-card]");
          if (i === STAGES.length - 1) {
            // Latar gelap terbuka dari kartu membulat ke selebar layar. Inset tetap di dalam padding,
            // jadi teks putih selalu berada di atas latar gelap.
            tl.fromTo(li, { clipPath: "inset(4% 4% round 28px)" }, { clipPath: "inset(0% 0% round 0px)", duration: 0.6 }, 0);
          }
          if (display) tl.fromTo(display, { x: -48, scale: 0.86, transformOrigin: "0% 50%" }, { x: 0, scale: 1, duration: 1 }, 0);
          if (copy.length) tl.fromTo(copy, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.12 }, 0.1);
          if (card) {
            tl.fromTo(
              card,
              { rotateX: 22, y: 48, opacity: 0.35, transformPerspective: 900, transformOrigin: "50% 0%" },
              { rotateX: 0, y: 0, opacity: 1, duration: 0.7 },
              0.3,
            );
          }
        });
        return () => setMobileStage(0);
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  const goTo = (i: number) => {
    const st = stRef.current;
    if (!st) return;
    window.scrollTo({ top: st.start + ((i + 0.5) / STAGES.length) * (st.end - st.start), behavior: "smooth" });
  };

  const dark = pinned && active === STAGES.length - 1;

  return (
    <section
      ref={ref}
      aria-label="Tahapan pencatatan data member"
      className={cn("relative transition-colors duration-700 lg:min-h-dvh", dark ? "bg-[#0d1d33] text-white" : "bg-surface-2")}
    >
      {/* Mobile: penanda tahap yang menempel di bawah header. Tinggi 0 agar tidak menggeser tata letak. */}
      <div aria-hidden className="pointer-events-none sticky top-[69px] z-20 h-0 lg:hidden">
        <div
          data-stage-bar
          className="invisible mx-auto mt-2 flex w-fit items-center gap-3 rounded-full border border-border bg-surface/90 px-3.5 py-2 text-xs font-semibold text-foreground opacity-0 shadow-[0_10px_30px_-18px_rgba(16,35,63,0.5)] backdrop-blur-md"
        >
          <span className="tabular-nums">
            Tahap {mobileStage + 1}/{STAGES.length}
          </span>
          <span className="flex gap-1">
            {STAGES.map((s) => (
              <span key={s.label} className="block h-1 w-5 overflow-hidden rounded-full bg-border-strong/60">
                <span data-stage-fill className="block h-full w-full origin-left scale-x-0 rounded-full bg-marker" />
              </span>
            ))}
          </span>
        </div>
      </div>
      <div className={cn("mx-auto max-w-[1240px] px-5 md:px-10", pinned && "relative h-dvh")}>
        {pinned && (
          <div className="absolute top-[14vh] left-5 z-10 flex gap-2 md:left-10" role="tablist" aria-label="Pilih tahap">
            {STAGES.map((s, i) => (
              <button
                key={s.label}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={`Tahap ${i + 1}: ${s.label}`}
                onClick={() => goTo(i)}
                className="grid h-11 place-items-center"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-all duration-500",
                    i === active ? "w-10 bg-marker" : cn("w-4", dark ? "bg-white/25" : "bg-border-strong"),
                  )}
                />
              </button>
            ))}
          </div>
        )}
        <ol className={cn(pinned ? "relative h-full" : "grid gap-0 py-6")}>
          {STAGES.map((s, i) => {
            const last = i === STAGES.length - 1;
            const visible = !pinned || i === active;
            return (
              <li
                key={s.label}
                data-stage
                aria-hidden={pinned && !visible ? true : undefined}
                className={cn(
                  "grid items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16",
                  pinned
                    ? cn("absolute inset-0 pt-[20vh] pb-[8vh] transition-all duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)]", visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0")
                    : cn("py-14", last && "-mx-5 rounded-none bg-[#0d1d33] px-5 text-white md:-mx-10 md:px-10"),
                )}
              >
                <div className="min-w-0">
                  <p data-stage-copy className={cn("text-sm font-semibold", last ? "text-marker" : "text-primary")}>
                    Tahap {i + 1}: {s.label}
                  </p>
                  <p
                    aria-hidden
                    data-stage-display
                    className={cn(
                      "mt-3 text-[clamp(2.6rem,8vw,6.5rem)] leading-[0.95] break-words",
                      s.mono ? "font-mono font-bold tracking-tight" : "font-extrabold tracking-[-0.04em]",
                      last ? "text-white" : "text-foreground",
                    )}
                  >
                    {s.display}
                  </p>
                  <h3 data-stage-copy className="mt-8 max-w-[22ch] text-2xl leading-tight font-bold md:text-[2rem]">{s.title}</h3>
                  <p data-stage-copy className={cn("mt-3 max-w-[52ch]", last ? "text-white/72" : "text-muted")}>{s.body}</p>
                </div>
                <div
                  data-stage-card
                  className={cn(
                    "rounded-[1.75rem] border p-6 shadow-[0_30px_60px_-36px_rgba(16,35,63,0.45)] md:p-7",
                    last ? "border-white/12 bg-white/5" : "border-border bg-surface",
                  )}
                >
                  <div className={cn("mb-5 flex items-center justify-between border-b pb-4 text-xs font-semibold", last ? "border-white/12 text-white/70" : "border-border text-muted")}>
                    <span>Panel RMS</span>
                    <span>{i + 1}/{STAGES.length}</span>
                  </div>
                  {s.card}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
