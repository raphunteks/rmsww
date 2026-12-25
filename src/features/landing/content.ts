import type { FaqItem } from "./faq";

export const SITE = {
  name: "Register Referral",
  title: "Register Referral: Pencatatan Referral Tanpa Data Ganda",
  description:
    "Panel internal pencatatan data member referral: pasangan UserID dan Referral dicek atomik, nomor HP tetap utuh, dan setiap perubahan masuk log audit.",
} as const;

export const FAQ: FaqItem[] = [
  {
    q: "Siapa yang bisa membuat akun?",
    a: "Hanya Superadmin. Tidak ada pendaftaran publik. Superadmin membuat akun staff, mengatur peran, dan bisa menonaktifkannya kapan saja; akun yang dinonaktifkan langsung kehilangan akses.",
  },
  {
    q: "Apa yang terjadi kalau dua staff menyimpan data yang sama bersamaan?",
    a: "Hanya satu yang tercatat. Pemeriksaan keunikan berjalan atomik di server, jadi permintaan kedua mendapat jawaban \"Data sudah terdaftar\" meskipun dikirim di detik yang sama.",
  },
  {
    q: "Kenapa respons duplikat tidak menyebut pemilik data?",
    a: "Supaya data antar staff tetap terpisah. Staff hanya perlu tahu pasangan itu sudah ada; siapa yang mencatat lebih dulu hanya terlihat oleh Superadmin.",
  },
  {
    q: "Apakah nomor HP boleh sama di beberapa data?",
    a: "Boleh. Nomor HP disimpan sebagai teks apa adanya, termasuk angka 0 di depan, dan tidak ikut aturan keunikan. Yang dijaga unik hanya pasangan UserID dan Referral.",
  },
  {
    q: "Bagaimana kalau lupa kata sandi?",
    a: "Isi email di halaman Lupa kata sandi, lalu hubungi Superadmin. Superadmin membuat tautan pemulihan sekali pakai yang berlaku 15 menit untuk membuat kata sandi baru.",
  },
  {
    q: "Jam di panel mengikuti zona waktu apa?",
    a: "Zona waktu perangkat masing-masing pengguna. Data selalu disimpan dalam UTC, lalu ditampilkan sebagai WIB, WITA, WIT, atau zona lain sesuai perangkat yang membuka panel.",
  },
];
