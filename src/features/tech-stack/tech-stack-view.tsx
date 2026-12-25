import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { BrandLogo } from "./brand-logo";
import { DEPLOY_REGION, TECH_GROUPS, type TechItem } from "./data";

const CARD =
  "flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_0_rgba(22,32,44,0.04),0_12px_28px_-20px_rgba(22,32,44,0.25)]";

function TechCard({ item }: { item: TechItem }) {
  return (
    <article className={CARD}>
      <div className="flex items-start gap-3">
        <BrandLogo name={item.name} icon={item.icon} monogram={item.monogram} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{item.name}</h3>
          <p className="mt-0.5 font-mono text-xs text-muted" data-testid="tech-version">{item.version}</p>
        </div>
      </div>
      <p className="flex-1 text-sm text-muted">{item.description}</p>
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary hover:underline"
      >
        Situs resmi<span className="sr-only"> {item.name} (tab baru)</span>
        <ArrowUpRight aria-hidden className="size-3.5" />
      </a>
    </article>
  );
}

function SummaryStrip() {
  const total = TECH_GROUPS.reduce((n, g) => n + g.items.length, 0);
  return (
    <section aria-label="Ringkasan tech stack" className="mb-8">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <li className="rounded-2xl border border-border bg-primary-soft px-4 py-3">
          <p className="text-xs font-medium text-primary">Total</p>
          <p className="text-2xl font-bold text-primary">{total}</p>
        </li>
        {TECH_GROUPS.map((g) => (
          <li key={g.id}>
            <a href={`#${g.id}`} className="block h-full rounded-2xl border border-border bg-surface px-4 py-3 transition-colors hover:bg-surface-2">
              <p className="truncate text-xs font-medium text-muted">{g.title}</p>
              <p className="text-2xl font-bold">{g.items.length}</p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FLOW = [
  { title: "Browser", sub: "Staff dan Superadmin", notes: ["Cookie sesi httpOnly", "CSP dengan nonce per request"] },
  { title: "Next.js di Vercel", sub: `Region ${DEPLOY_REGION}`, notes: ["Server Actions dan route API", "Hash kata sandi scrypt", "Penjagaan halaman per peran"] },
  { title: "Upstash Redis", sub: "REST, serverless", notes: ["Skrip Lua atomik untuk keunikan data", "Rate limit sliding window"] },
];

function Architecture() {
  return (
    <Panel title="Arsitektur" description="Alur satu permintaan dari peramban sampai ke penyimpanan data." className="mb-10">
      <ol className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
        {FLOW.map((node, i) => (
          <li key={node.title} className="contents">
            {i > 0 && (
              <span aria-hidden className="grid place-items-center text-muted">
                <ArrowRight className="size-5 rotate-90 lg:rotate-0" />
              </span>
            )}
            <div className="rounded-xl border border-border bg-surface-2 p-4">
              <p className="font-semibold">{node.title}</p>
              <p className="text-xs text-muted">{node.sub}</p>
              <ul className="mt-3 grid gap-1.5 text-sm">
                {node.notes.map((n) => (
                  <li key={n} className="flex gap-2">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-marker" />
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function TechStackView() {
  return (
    <>
      <SummaryStrip />
      <Architecture />
      <div className="grid gap-10">
        {TECH_GROUPS.map((g) => (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-title`} className="scroll-mt-24">
            <h2 id={`${g.id}-title`} className="mb-4 flex items-baseline gap-2 text-lg font-bold">
              {g.title}
              <span className="text-sm font-medium text-muted">{g.items.length} teknologi</span>
            </h2>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {g.items.map((item) => (
                <li key={`${g.id}-${item.name}`}>
                  <TechCard item={item} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
