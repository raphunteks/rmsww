import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="text-6xl font-extrabold text-primary tnum">404</p>
        <h1 className="mt-3 text-2xl font-bold">Halaman tidak ada di register</h1>
        <p className="mt-2 text-muted">Alamatnya mungkin salah ketik, atau halaman ini sudah dipindahkan.</p>
        <Button asChild className="mt-6"><Link href="/">Kembali ke dashboard</Link></Button>
      </div>
    </main>
  );
}
