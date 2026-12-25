"use client";
import { useDeferredValue, useMemo, useRef, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Tabs } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Download, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { CountUp } from "@/components/motion/count-up";
import { cn } from "@/lib/utils";
import { FIELD_MESSAGES } from "@/lib/errors";
import { toCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import {
  markInBatchDuplicates, memberFormSchema, parseBulkText, type ParsedBulkRow,
} from "@/lib/validation/referral";
import { submitBulkAction, submitSingleAction } from "./actions";
import { ReceiptSlip, type SlipData } from "./receipt-slip";

type FormValues = { userId: string; phoneNumber: string; referral: string };

function newKey() {
  return `k_${crypto.randomUUID().replace(/-/g, "")}`;
}

/** Reuses the same idempotency key while the payload is unchanged and unanswered. */
function useIdempotencyKey() {
  const ref = useRef<{ key: string; sig: string } | null>(null);
  return {
    keyFor(sig: string) {
      if (!ref.current || ref.current.sig !== sig) ref.current = { key: newKey(), sig };
      return ref.current.key;
    },
    settle() {
      ref.current = null;
    },
  };
}

const tabTrigger =
  "relative min-h-11 px-4 text-sm font-semibold text-muted data-[state=active]:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md";

export function ReferralEntry({ inputBy, bulkLimit, timezone }: { inputBy: string; bulkLimit: number; timezone: string }) {
  const [tab, setTab] = useState("single");
  return (
    <Tabs.Root value={tab} onValueChange={setTab}>
      <Tabs.List aria-label="Cara input" className="mb-6 inline-flex gap-1 rounded-lg border border-border bg-surface p-1">
        {[
          ["single", "Satu data"],
          ["bulk", "Input massal"],
        ].map(([v, label]) => (
          <Tabs.Trigger key={v} value={v!} className={tabTrigger}>
            {tab === v && (
              <motion.span layoutId="entry-tab" className="absolute inset-0 rounded-md bg-primary-soft" transition={{ duration: 0.3 }} />
            )}
            <span className="relative">{label}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value="single" className="outline-none">
        <SingleEntry inputBy={inputBy} timezone={timezone} />
      </Tabs.Content>
      <Tabs.Content value="bulk" className="outline-none">
        <BulkEntry bulkLimit={bulkLimit} />
      </Tabs.Content>
    </Tabs.Root>
  );
}

function SingleEntry({ inputBy, timezone }: { inputBy: string; timezone: string }) {
  const [pending, startTransition] = useTransition();
  const [slip, setSlip] = useState<{ data: SlipData; key: string } | null>(null);
  const idem = useIdempotencyKey();
  const form = useForm<FormValues>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: { userId: "", phoneNumber: "", referral: "" },
    mode: "onTouched",
  });
  const { register, handleSubmit, formState, setError, reset, setFocus } = form;
  const err = (name: keyof FormValues) => {
    const m = formState.errors[name]?.message;
    return m ? (FIELD_MESSAGES[m] ?? m) : undefined;
  };

  const onSubmit = handleSubmit((values) => {
    const key = idem.keyFor(JSON.stringify(values));
    startTransition(async () => {
      const res = await submitSingleAction({ ...values, idempotencyKey: key });
      if (!res.ok) {
        // Network/server failure keeps the key so a retry cannot double-submit.
        if (res.code !== "INTERNAL_SERVER_ERROR") idem.settle();
        toast.error(res.message);
        return;
      }
      idem.settle();
      const row = res.data.results[0];
      if (!row) {
        toast.error("Respons server tidak lengkap. Coba lagi.");
        return;
      }
      if (row.status === "invalid") {
        const code = row.errorCode ?? "";
        const field: keyof FormValues = code.startsWith("PHONE") ? "phoneNumber" : code.startsWith("REFERRAL") ? "referral" : "userId";
        setError(field, { message: code });
        return;
      }
      const data: SlipData = {
        status: row.status === "accepted" ? "accepted" : "duplicate",
        userId: values.userId.trim(),
        phoneNumber: values.phoneNumber.trim(),
        referral: values.referral.trim(),
        inputBy,
        at: formatDateTime(new Date().toISOString(), timezone),
      };
      setSlip({ data, key: res.data.batchId });
      if (data.status === "accepted") {
        toast.success("Data berhasil disimpan.");
        reset({ userId: "", phoneNumber: "", referral: "" });
        setFocus("userId");
      } else {
        toast.error("Data sudah terdaftar.");
      }
    });
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form onSubmit={onSubmit} noValidate className="grid content-start gap-5 rounded-lg border border-border bg-surface p-5 sm:p-6">
        <Field label="UserID" htmlFor="userId" error={err("userId")}>
          <Input id="userId" autoComplete="off" spellCheck={false} maxLength={128} aria-invalid={Boolean(err("userId"))} aria-describedby={err("userId") ? "userId-error" : undefined} {...register("userId")} />
        </Field>
        <Field label="Nomor HP" htmlFor="phoneNumber" error={err("phoneNumber")} hint="6–15 digit, boleh diawali +. Angka 0 di depan tetap disimpan.">
          <Input id="phoneNumber" inputMode="tel" autoComplete="off" maxLength={16} className="tnum" aria-invalid={Boolean(err("phoneNumber"))} aria-describedby={err("phoneNumber") ? "phoneNumber-error" : "phoneNumber-hint"} {...register("phoneNumber")} />
        </Field>
        <Field label="Referral" htmlFor="referral" error={err("referral")}>
          <Input id="referral" autoComplete="off" spellCheck={false} maxLength={128} aria-invalid={Boolean(err("referral"))} aria-describedby={err("referral") ? "referral-error" : undefined} {...register("referral")} />
        </Field>
        <Field label="Diinput oleh" htmlFor="inputBy" hint="Diambil otomatis dari akun yang sedang masuk.">
          <Input id="inputBy" value={inputBy} readOnly tabIndex={-1} aria-readonly="true" />
        </Field>
        <Button type="submit" disabled={pending} className="justify-self-start">
          <Send /> {pending ? "Menyimpan…" : "Simpan data"}
        </Button>
      </form>
      <div className="grid content-start gap-3">
        <h2 className="text-sm font-semibold text-muted">Slip terakhir</h2>
        {slip ? (
          <ReceiptSlip data={slip.data} slipKey={slip.key} />
        ) : (
          <div className="grid min-h-52 place-items-center rounded-lg border border-dashed border-border-strong p-6 text-center text-sm text-muted">
            Slip hasil pemeriksaan muncul di sini setelah Anda menyimpan data.
          </div>
        )}
      </div>
    </div>
  );
}

interface MergedResult {
  row: number;
  userId: string;
  phoneNumber: string;
  referral: string;
  status: "accepted" | "duplicate" | "invalid" | "failed";
  errorCode?: string;
}

const STATUS_LABEL: Record<MergedResult["status"], string> = {
  accepted: "Tercatat",
  duplicate: "Sudah terdaftar",
  invalid: "Tidak valid",
  failed: "Gagal",
};
const STATUS_TONE = { accepted: "success", duplicate: "danger", invalid: "marker", failed: "danger" } as const;

function BulkEntry({ bulkLimit }: { bulkLimit: number }) {
  const [text, setText] = useState("");
  const deferred = useDeferredValue(text);
  const parsed = useMemo(() => parseBulkText(deferred), [deferred]);
  const inBatchDup = useMemo(() => markInBatchDuplicates(parsed), [parsed]);
  const [pending, startTransition] = useTransition();
  const [results, setResults] = useState<{ batchId: string; replayed: boolean; rows: MergedResult[] } | null>(null);
  const idem = useIdempotencyKey();

  const valid = parsed.filter((r) => !r.error).length;
  const tooMany = parsed.length > bulkLimit;

  const submit = () => {
    if (!parsed.length || tooMany) return;
    const sendable = parsed.filter((r) => r.error !== "COLUMN_COUNT");
    const payload = sendable.map((r) => ({ userId: r.userId, phoneNumber: r.phoneNumber, referral: r.referral }));
    const key = idem.keyFor(JSON.stringify(payload));
    startTransition(async () => {
      let merged: MergedResult[];
      let batchId = "";
      let replayed = false;
      if (payload.length) {
        const res = await submitBulkAction({ rows: payload, idempotencyKey: key });
        if (!res.ok) {
          if (res.code !== "INTERNAL_SERVER_ERROR") idem.settle();
          toast.error(res.message);
          return;
        }
        idem.settle();
        batchId = res.data.batchId;
        replayed = res.data.replayed;
        const byIndex = new Map(res.data.results.map((r) => [r.row, r]));
        merged = parsed.map((p: ParsedBulkRow) => {
          const base = { row: p.row, userId: p.userId, phoneNumber: p.phoneNumber, referral: p.referral };
          if (p.error === "COLUMN_COUNT") return { ...base, status: "invalid" as const, errorCode: "COLUMN_COUNT" };
          const r = byIndex.get(sendable.indexOf(p) + 1);
          return r ? { ...base, status: r.status, errorCode: r.errorCode } : { ...base, status: "failed" as const };
        });
      } else {
        merged = parsed.map((p) => ({ row: p.row, userId: p.userId, phoneNumber: p.phoneNumber, referral: p.referral, status: "invalid" as const, errorCode: p.error ?? "ROW_INVALID" }));
      }
      setResults({ batchId, replayed, rows: merged });
      const acc = merged.filter((m) => m.status === "accepted").length;
      toast.success(`${acc} dari ${merged.length} baris tercatat.`);
    });
  };

  const summary = results
    ? (["accepted", "duplicate", "invalid", "failed"] as const).map((s) => [s, results.rows.filter((r) => r.status === s).length] as const)
    : null;

  const download = () => {
    if (!results) return;
    const csv = toCsv(
      ["Baris", "UserID", "Nomor HP", "Referral", "Status", "Keterangan"],
      results.rows.map((r) => [r.row, r.userId, r.phoneNumber, r.referral, STATUS_LABEL[r.status], r.errorCode ? (FIELD_MESSAGES[r.errorCode] ?? r.errorCode) : ""]),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hasil-input-massal-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-6">
      <div className="grid gap-5 rounded-lg border border-border bg-surface p-5 sm:p-6">
        <Field
          label="Data massal"
          htmlFor="bulk"
          hint={<>Satu baris satu data, format <code className="font-semibold text-foreground">UserID,Nomor HP,Referral</code>. Contoh: USER001,081234567890,REF001. Maksimal {bulkLimit} baris.</>}
        >
          <Textarea
            id="bulk"
            rows={9}
            spellCheck={false}
            className="font-[inherit] tnum"
            placeholder={"USER001,081234567890,REF001\nUSER002,081298765432,REF001"}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResults(null);
            }}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={submit} disabled={pending || !parsed.length || tooMany}>
            <Send /> {pending ? "Memproses…" : `Kirim ${parsed.length} baris`}
          </Button>
          <p className={cn("text-sm", tooMany ? "text-danger" : "text-muted")}>
            {tooMany
              ? `Terlalu banyak baris (${parsed.length}). Batas ${bulkLimit} baris per kiriman.`
              : parsed.length
                ? `${valid} baris siap, ${parsed.length - valid} perlu diperbaiki${inBatchDup.size ? `, ${inBatchDup.size} kembar dalam kiriman ini` : ""}.`
                : "Tempel data dari spreadsheet atau ketik langsung."}
          </p>
        </div>
      </div>

      {!results && parsed.length > 0 && (
        <section aria-label="Pratinjau" className="overflow-hidden rounded-lg border border-border bg-surface">
          <h2 className="border-b border-border px-5 py-3 text-sm font-bold">Pratinjau ({parsed.length} baris)</h2>
          <BulkTable
            rows={parsed.slice(0, 200).map((p) => ({
              row: p.row, userId: p.userId, phoneNumber: p.phoneNumber, referral: p.referral,
              status: p.error ? "invalid" : inBatchDup.has(p.row) ? "duplicate" : "accepted",
              errorCode: p.error ?? (inBatchDup.has(p.row) ? "IN_BATCH" : undefined),
            }))}
            preview
          />
          {parsed.length > 200 && <p className="px-5 py-3 text-sm text-muted">Menampilkan 200 baris pertama.</p>}
        </section>
      )}

      {results && summary && (
        <section aria-label="Hasil input massal" className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <dl className="flex flex-wrap divide-x divide-border">
              {summary.map(([s, n]) => (
                <div key={s} className="px-4 first:pl-0">
                  <dt className="text-xs text-muted">{STATUS_LABEL[s]}</dt>
                  <dd className="text-xl font-bold tnum">
                    <CountUp value={n} />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={download}>
                <Download /> Unduh hasil
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setText(""); setResults(null); }}>
                <RotateCcw /> Input baru
              </Button>
            </div>
          </div>
          {results.replayed && (
            <p className="border-b border-border bg-marker-soft px-5 py-2 text-sm">Kiriman ini sudah diproses sebelumnya; hasil yang ditampilkan adalah hasil yang tersimpan.</p>
          )}
          <BulkTable rows={results.rows} />
        </section>
      )}
    </div>
  );
}

function BulkTable({ rows, preview }: { rows: MergedResult[]; preview?: boolean }) {
  return (
    <div className="max-h-[28rem] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-2 text-left text-xs text-muted">
          <tr>
            <th scope="col" className="w-16 px-5 py-2.5 font-semibold">Baris</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">UserID</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Nomor HP</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Referral</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">{preview ? "Pemeriksaan awal" : "Hasil"}</th>
          </tr>
        </thead>
        <motion.tbody initial={false}>
          <AnimatePresence initial={!preview}>
            {rows.map((r, i) => (
              <motion.tr
                key={`${r.row}-${r.status}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 20) * 0.02 } }}
                exit={{ opacity: 0 }}
                className="border-t border-border"
              >
                <td className="px-5 py-2 text-muted tnum">{r.row}</td>
                <td className="max-w-[14rem] truncate px-3 py-2 font-medium">{r.userId || "—"}</td>
                <td className="px-3 py-2 tnum">{r.phoneNumber || "—"}</td>
                <td className="max-w-[14rem] truncate px-3 py-2">{r.referral || "—"}</td>
                <td className="px-3 py-2">
                  {preview ? (
                    r.status === "accepted" ? (
                      <Badge tone="neutral">Siap dikirim</Badge>
                    ) : r.errorCode === "IN_BATCH" ? (
                      <Badge tone="danger">Kembar di kiriman ini</Badge>
                    ) : (
                      <span className="text-danger">{FIELD_MESSAGES[r.errorCode ?? ""] ?? "Tidak valid"}</span>
                    )
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                      {r.status === "invalid" && r.errorCode && <span className="text-muted">{FIELD_MESSAGES[r.errorCode] ?? r.errorCode}</span>}
                    </span>
                  )}
                </td>
              </motion.tr>
            ))}
          </AnimatePresence>
        </motion.tbody>
      </table>
    </div>
  );
}
