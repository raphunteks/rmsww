"use client";
import { Button } from "@/components/ui/button";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[60dvh] place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold">Halaman gagal dimuat</h1>
        <p className="mt-2 text-muted">Server tidak merespons dengan benar. Data Anda tidak berubah. Coba muat ulang.</p>
        <Button className="mt-6" onClick={reset}>Muat ulang</Button>
      </div>
    </main>
  );
}
