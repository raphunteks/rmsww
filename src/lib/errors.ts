/** Stable API error codes (ARCHITECTURE.md) and their Indonesian user messages. */
export const ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "ACCOUNT_INACTIVE",
  "INVALID_INPUT",
  "DUPLICATE_REFERRAL",
  "IDEMPOTENCY_CONFLICT",
  "CONFLICT",
  "RATE_LIMIT_EXCEEDED",
  "NOT_FOUND",
  "INTERNAL_SERVER_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_INACTIVE: 403,
  INVALID_INPUT: 422,
  DUPLICATE_REFERRAL: 409,
  IDEMPOTENCY_CONFLICT: 409,
  CONFLICT: 409,
  RATE_LIMIT_EXCEEDED: 429,
  NOT_FOUND: 404,
  INTERNAL_SERVER_ERROR: 500,
};

export const MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Sesi Anda berakhir. Silakan masuk kembali.",
  FORBIDDEN: "Anda tidak memiliki akses untuk tindakan ini.",
  ACCOUNT_INACTIVE: "Akun Anda dinonaktifkan. Hubungi Superadmin.",
  INVALID_INPUT: "Data tidak valid. Periksa kembali isian Anda.",
  DUPLICATE_REFERRAL: "Data sudah terdaftar.",
  IDEMPOTENCY_CONFLICT: "Permintaan ini bertabrakan dengan pengiriman sebelumnya. Muat ulang halaman lalu coba lagi.",
  CONFLICT: "Data bertabrakan dengan data lain. Periksa kembali isian Anda.",
  RATE_LIMIT_EXCEEDED: "Terlalu banyak pengiriman. Tunggu sebentar lalu coba lagi.",
  NOT_FOUND: "Data tidak ditemukan.",
  INTERNAL_SERVER_ERROR: "Terjadi kesalahan pada server. Coba lagi beberapa saat lagi.",
};

/** Field-level codes produced by the database and the client parser. */
export const FIELD_MESSAGES: Record<string, string> = {
  USER_ID_REQUIRED: "UserID wajib diisi.",
  USER_ID_TOO_LONG: "UserID maksimal 128 karakter.",
  USER_ID_INVALID: "UserID hanya boleh berisi huruf, angka, spasi, dan tanda baca standar (ASCII).",
  REFERRAL_REQUIRED: "Referral wajib diisi.",
  REFERRAL_TOO_LONG: "Referral maksimal 128 karakter.",
  REFERRAL_INVALID: "Referral hanya boleh berisi huruf, angka, spasi, dan tanda baca standar (ASCII).",
  PHONE_REQUIRED: "Nomor HP wajib diisi.",
  PHONE_INVALID: "Nomor HP harus 6–15 digit angka, boleh diawali +.",
  ROW_INVALID: "Baris tidak dapat dibaca.",
  COLUMN_COUNT: "Baris harus berisi tepat 3 kolom: UserID,Nomor HP,Referral.",
  DUPLICATE_REFERRAL: "Data sudah terdaftar.",
  BATCH_TOO_LARGE: "Jumlah baris melebihi batas input massal.",
  ROWS_EMPTY: "Tidak ada baris untuk dikirim.",
  PAYLOAD_TOO_LARGE: "Ukuran data terlalu besar.",
  IDEMPOTENCY_KEY_INVALID: "Kunci pengiriman tidak valid. Muat ulang halaman.",
  FULL_NAME_INVALID: "Nama wajib diisi (maksimal 120 karakter).",
  OWNER_INVALID: "Pemilik tujuan harus akun yang aktif.",
  OWNER_UNCHANGED: "Pemilik tujuan sama dengan pemilik saat ini.",
  TIMEZONE_INVALID: "Zona waktu tidak dikenal.",
  NUMBER_INVALID: "Nilai harus berupa angka bulat.",
  NUMBER_OUT_OF_RANGE: "Nilai di luar rentang yang diizinkan.",
  SELF_ROLE_OR_STATUS_CHANGE: "Anda tidak dapat mengubah role atau status akun Anda sendiri.",
  LAST_SUPERADMIN: "Harus tersisa minimal satu Superadmin aktif.",
  ALREADY_DELETED: "Data sudah dihapus.",
  NOT_DELETED: "Data tidak dalam status terhapus.",
  EMAIL_TAKEN: "Email sudah dipakai akun lain.",
  EMAIL_INVALID: "Format email tidak valid.",
  USERNAME_TAKEN: "UserID sudah dipakai akun lain.",
  USERNAME_REQUIRED: "UserID wajib diisi.",
  USERNAME_INVALID: "UserID harus 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip.",
  SELF_DELETE: "Anda tidak dapat menghapus akun Anda sendiri.",
  TRANSFER_TARGET_INVALID: "Akun tujuan pemindahan data harus akun aktif yang tidak ikut dihapus.",
  IDS_INVALID: "Pilih 1–100 akun yang valid untuk dihapus.",
  MEMBER_IDS_INVALID: "Pilih 1–200 data member yang valid.",
  STAFF_CHANGED: "Data akun berubah di tempat lain. Muat ulang halaman lalu coba lagi.",
  PASSWORD_WEAK: "Kata sandi minimal 10 karakter, berisi huruf dan angka.",
  MAIL_NOT_CONFIGURED: "Email backup belum diatur. Isi SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM, dan BACKUP_EMAIL_TO di environment.",
  MAIL_SEND_FAILED: "Email backup gagal dikirim. Periksa pengaturan SMTP lalu coba lagi.",
  RESTORE_IN_PROGRESS: "Pemulihan lain sedang berjalan. Tunggu sampai selesai.",
  RESTORE_ACTOR_MISSING: "Mode ganti semua ditolak: akun Anda tidak ada di backup sebagai Superadmin aktif, jadi Anda akan terkunci.",
  RESTORE_CONFIRM: "Ketik GANTI SEMUA untuk memastikan Anda ingin mengganti seluruh data.",
  RESTORE_SAFETY_FAILED: "Backup pengaman sebelum ganti semua gagal dikirim, jadi pemulihan dibatalkan.",
  BACKUP_FILE_MISSING: "Pilih file backup .rmsdb terlebih dahulu.",
  BACKUP_FILE_TOO_BIG: "Ukuran file backup maksimal 4 MB.",
  BACKUP_NOT_RMSDB: "File ini bukan backup RMS (.rmsdb).",
  BACKUP_VERSION: "Versi file backup tidak dikenali.",
  BACKUP_KEY_REQUIRED: "File backup ini terenkripsi, tetapi BACKUP_ENCRYPTION_KEY belum diisi di server.",
  BACKUP_KEY_WRONG: "File backup tidak bisa dibuka: kunci enkripsi berbeda atau file rusak.",
  BACKUP_CORRUPT: "File backup rusak atau tidak lengkap.",
  BACKUP_TOO_LARGE: "Isi file backup terlalu besar.",
  BACKUP_SCHEMA: "Isi file backup tidak sesuai format RMS.",
};

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly detail?: string,
  ) {
    super(code);
    this.name = "AppError";
  }
  get status() {
    return STATUS[this.code];
  }
  get userMessage() {
    return (this.detail && FIELD_MESSAGES[this.detail]) || MESSAGES[this.code];
  }
}

const DB_CODE_MAP: Record<string, ErrorCode> = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  ACCOUNT_INACTIVE: "ACCOUNT_INACTIVE",
  INVALID_INPUT: "INVALID_INPUT",
  INVALID_STATE: "INVALID_INPUT",
  DUPLICATE_REFERRAL: "DUPLICATE_REFERRAL",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  RATE_LIMIT_EXCEEDED: "RATE_LIMIT_EXCEEDED",
  NOT_FOUND: "NOT_FOUND",
  LAST_SUPERADMIN: "INVALID_INPUT",
};

/**
 * Converts a PostgREST/Postgres error into an AppError. Raw SQL text never
 * leaves the server: unknown errors become INTERNAL_SERVER_ERROR.
 */
export function fromDbError(error: { message?: string; details?: string | null; code?: string } | null): AppError {
  const msg = error?.message ?? "";
  const mapped = DB_CODE_MAP[msg];
  if (mapped) {
    const detail = msg === "LAST_SUPERADMIN" ? "LAST_SUPERADMIN" : (error?.details ?? undefined);
    return new AppError(mapped, detail || undefined);
  }
  if (error?.code === "42501") return new AppError("FORBIDDEN");
  if (error?.code === "23505") return new AppError("DUPLICATE_REFERRAL");
  if (error?.code === "PGRST301" || error?.code === "PGRST302") return new AppError("UNAUTHENTICATED");
  return new AppError("INTERNAL_SERVER_ERROR");
}

export function toAppError(e: unknown): AppError {
  return e instanceof AppError ? e : new AppError("INTERNAL_SERVER_ERROR");
}
