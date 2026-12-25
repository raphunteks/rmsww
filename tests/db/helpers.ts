import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for DB integration tests (run `npm run test:db`).");

export const pool = new pg.Pool({ connectionString: url, max: 60 });

export type Role = "superadmin" | "staff";

export function uniq(prefix = "T"): string {
  return `${prefix}${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

export function key(): string {
  return `k_${randomUUID()}`;
}

/** Creates an auth user (profile is created by trigger) as the DB owner. */
export async function createUser(opts: { name?: string; role?: Role; active?: boolean } = {}) {
  const email = `${uniq("u").toLowerCase()}@test.local`;
  const { rows } = await pool.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, { full_name: opts.name ?? "Staf Uji", role: "superadmin" /* must be ignored */ }],
  );
  const id = rows[0]!.id;
  if (opts.role === "superadmin" || opts.active === false) {
    await pool.query("update public.profiles set role = $2, is_active = $3 where id = $1", [
      id,
      opts.role ?? "staff",
      opts.active ?? true,
    ]);
  }
  return { id, email };
}

/** Runs fn inside a transaction as the `authenticated` API role with the given JWT subject. */
export async function as<T>(
  uid: string | null,
  fn: (c: pg.PoolClient) => Promise<T>,
  role: "authenticated" | "anon" | "service_role" = "authenticated",
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${role}`);
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(uid ? { sub: uid, role } : { role }),
    ]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export interface SubmitResult {
  batchId: string;
  replayed: boolean;
  results: { row: number; status: string; errorCode?: string }[];
  summary: { total: number; accepted: number; duplicate: number; invalid: number; failed: number };
}

export async function submit(uid: string, userId: string, phone: string, referral: string, k = key()) {
  return as(uid, async (c) => {
    const { rows } = await c.query<{ r: SubmitResult }>(
      "select public.submit_referral($1, $2, $3, $4) as r",
      [userId, phone, referral, k],
    );
    return rows[0]!.r;
  });
}

export async function submitBulk(uid: string, rows: unknown[], k = key()) {
  return as(uid, async (c) => {
    const res = await c.query<{ r: SubmitResult }>("select public.submit_referrals_bulk($1::jsonb, $2) as r", [
      JSON.stringify(rows),
      k,
    ]);
    return res.rows[0]!.r;
  });
}

/** Returns the stable error code (SQL MESSAGE) of a rejected promise. */
export async function errorOf(p: Promise<unknown>): Promise<{ message: string; detail?: string; code?: string }> {
  try {
    await p;
  } catch (e) {
    const err = e as { message: string; detail?: string; code?: string };
    return { message: err.message, detail: err.detail, code: err.code };
  }
  throw new Error("expected rejection");
}

export async function setSetting(k: string, v: unknown) {
  await pool.query("update public.app_settings set value = $2::jsonb where key = $1", [k, JSON.stringify(v)]);
}
