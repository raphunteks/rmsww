import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createUser, errorOf, key, pool, setSetting, submit, submitBulk, uniq } from "./helpers";

let staff1: string;
let staff2: string;
let staff4: string;
let admin: string;

beforeAll(async () => {
  await setSetting("submit_rate_per_minute", 600);
  staff1 = (await createUser({ name: "Staf Satu" })).id;
  staff2 = (await createUser({ name: "Staf Dua" })).id;
  staff4 = (await createUser({ name: "Staf Empat" })).id;
  admin = (await createUser({ name: "Admin", role: "superadmin" })).id;
});

afterAll(async () => {
  await setSetting("submit_rate_per_minute", 30);
  await pool.end();
});

describe("phone rules", () => {
  it("accepts the same phone across different pairs", async () => {
    const phone = "081234567890";
    const a = await submit(staff1, uniq("A"), phone, uniq("R"));
    const b = await submit(staff1, uniq("A"), phone, uniq("R"));
    expect(a.results[0]!.status).toBe("accepted");
    expect(b.results[0]!.status).toBe("accepted");
  });

  it("accepts same UserID with a different referral and the same phone", async () => {
    const u = uniq("U");
    const a = await submit(staff1, u, "081111111111", uniq("R"));
    const b = await submit(staff1, u, "081111111111", uniq("R"));
    expect([a.results[0]!.status, b.results[0]!.status]).toEqual(["accepted", "accepted"]);
  });

  it("rejects the same pair with a different phone as duplicate, without owner details", async () => {
    const u = uniq("U");
    const r = uniq("R");
    await submit(staff1, u, "081200000001", r);
    const dup = await submit(staff2, u, "089999999999", r);
    expect(dup.results[0]).toEqual({ row: 1, status: "duplicate", errorCode: "DUPLICATE_REFERRAL" });
    const text = JSON.stringify(dup);
    expect(text).not.toContain(staff1);
    expect(text).not.toContain("Staf Satu");
    expect(text).not.toContain("081200000001");
  });

  it("preserves leading zero and + prefix exactly, trimming surrounding whitespace", async () => {
    const u = uniq("U");
    await submit(staff1, u, "  0008123456 ", "REFZ");
    const u2 = uniq("U");
    await submit(staff1, u2, "+6281234567890", "REFZ");
    const { rows } = await pool.query(
      "select user_id, phone_number from public.referrals where user_id in ($1, $2) order by phone_number",
      [u, u2],
    );
    expect(rows.map((r) => r.phone_number)).toEqual(["+6281234567890", "0008123456"]);
  });

  it.each(["08123abc45", "0812 3456 78", "12345", "1234567890123456", "++62812345678", "", "   "])(
    "rejects invalid phone %j in single submission",
    async (phone) => {
      const res = await submit(staff1, uniq("U"), phone, uniq("R"));
      expect(res.results[0]!.status).toBe("invalid");
      expect(res.results[0]!.errorCode).toMatch(/^PHONE_/);
    },
  );

  it("rejects non-string phone (number) instead of coercing it", async () => {
    const res = await submitBulk(staff1, [{ userId: uniq("U"), phoneNumber: 81234567890, referral: "R1" }]);
    expect(res.results[0]).toMatchObject({ status: "invalid", errorCode: "PHONE_REQUIRED" });
  });

  it("enforces phone format in the database itself", async () => {
    const e = await errorOf(
      pool.query(
        "insert into public.referrals (user_id, phone_number, referral_code, created_by, owner_id) values ('X','08x','Y',$1,$1)",
        [staff1],
      ),
    );
    expect(e.code).toBe("23514");
  });
});

describe("global uniqueness", () => {
  it("A+B by Staff 1 succeeds, A+B by Staff 4 fails, A+C and X+B succeed", async () => {
    const A = uniq("A");
    const B = uniq("B");
    expect((await submit(staff1, A, "0811000001", B)).results[0]!.status).toBe("accepted");
    expect((await submit(staff4, A, "0811000002", B)).results[0]!.status).toBe("duplicate");
    expect((await submit(staff4, A, "0811000003", uniq("C"))).results[0]!.status).toBe("accepted");
    expect((await submit(staff4, uniq("X"), "0811000004", B)).results[0]!.status).toBe("accepted");
  });

  it("treats case and surrounding-whitespace variants as the same pair; keeps leading zeros", async () => {
    const base = `00${uniq("ab").toLowerCase()}`;
    const ref = `0ref${uniq("x").toLowerCase()}`;
    expect((await submit(staff1, base, "0812345678", ref)).results[0]!.status).toBe("accepted");
    const dup = await submit(staff2, `  ${base.toUpperCase()}  `, "0812345678", ` ${ref.toUpperCase()}`);
    expect(dup.results[0]!.status).toBe("duplicate");
    const { rows } = await pool.query(
      "select user_id, user_id_normalized, referral_normalized from public.referrals where user_id_normalized = upper($1)",
      [base],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(base);
    expect(rows[0].user_id_normalized.startsWith("00")).toBe(true);
  });

  it("rejects values longer than 128 characters and control characters", async () => {
    const long = await submit(staff1, "U".repeat(129), "0812345678", "R");
    expect(long.results[0]!.errorCode).toBe("USER_ID_TOO_LONG");
    const ctrl = await submit(staff1, "AB\u0007C", "0812345678", "R");
    expect(ctrl.results[0]!.errorCode).toBe("USER_ID_INVALID");
    const emptyRef = await submit(staff1, uniq("U"), "0812345678", "  ");
    expect(emptyRef.results[0]!.errorCode).toBe("REFERRAL_REQUIRED");
  });

  it("parallel identical submissions from different staff yield exactly one record", async () => {
    const A = uniq("P");
    const B = uniq("Q");
    const users = await Promise.all(Array.from({ length: 12 }, (_, i) => createUser({ name: `Paralel ${i}` })));
    const results = await Promise.all(users.map((u, i) => submit(u.id, A, `08120000${10 + i}`, B)));
    const statuses = results.map((r) => r.results[0]!.status);
    expect(statuses.filter((s) => s === "accepted")).toHaveLength(1);
    expect(statuses.filter((s) => s === "duplicate")).toHaveLength(11);
    const { rows } = await pool.query(
      "select count(*)::int n from public.referrals where user_id_normalized = $1 and referral_normalized = $2",
      [A, B],
    );
    expect(rows[0].n).toBe(1);
  });

  it("soft-deleted pairs stay reserved", async () => {
    const A = uniq("D");
    const B = uniq("E");
    await submit(staff1, A, "0812345678", B);
    const { rows } = await pool.query("select id from public.referrals where user_id = $1", [A]);
    await as(admin, (c) => c.query("select public.admin_soft_delete_referral($1)", [rows[0].id]));
    expect((await submit(staff2, A, "0812345678", B)).results[0]!.status).toBe("duplicate");
    await as(admin, (c) => c.query("select public.admin_restore_referral($1)", [rows[0].id]));
    const { rows: after } = await pool.query("select deleted_at from public.referrals where id = $1", [rows[0].id]);
    expect(after[0].deleted_at).toBeNull();
  });
});

describe("bulk engine and idempotency", () => {
  it("returns accurate ordered results for mixed rows; first occurrence in batch wins", async () => {
    const A = uniq("M");
    const existingU = uniq("EX");
    const existingR = uniq("EXR");
    await submit(staff2, existingU, "0812345678", existingR);
    const res = await submitBulk(staff1, [
      { userId: A, phoneNumber: "081234567890", referral: "REF1" },
      { userId: "", phoneNumber: "081234567890", referral: "REF1" },
      { userId: existingU.toLowerCase(), phoneNumber: "0812", referral: existingR },
      { userId: existingU, phoneNumber: "0812999999", referral: existingR },
      { userId: ` ${A.toLowerCase()} `, phoneNumber: "0899999999", referral: "ref1" },
      "not-an-object",
      { userId: uniq("N"), phoneNumber: "0812345678", referral: "REF2", ownerId: staff2, createdBy: staff2 },
    ]);
    expect(res.results).toEqual([
      { row: 1, status: "accepted" },
      { row: 2, status: "invalid", errorCode: "USER_ID_REQUIRED" },
      { row: 3, status: "invalid", errorCode: "PHONE_INVALID" },
      { row: 4, status: "duplicate", errorCode: "DUPLICATE_REFERRAL" },
      { row: 5, status: "duplicate", errorCode: "DUPLICATE_REFERRAL" },
      { row: 6, status: "invalid", errorCode: "ROW_INVALID" },
      { row: 7, status: "accepted" },
    ]);
    expect(res.summary).toEqual({ total: 7, accepted: 2, duplicate: 2, invalid: 3, failed: 0 });
    const { rows } = await pool.query(
      "select owner_id, created_by from public.referrals r join public.submission_attempts a on a.referral_id = r.id where a.batch_id = $1 and a.row_number = 7",
      [res.batchId],
    );
    expect(rows[0]).toEqual({ owner_id: staff1, created_by: staff1 }); // forged fields ignored
  });

  it("retry with the same key replays without creating extra attempts", async () => {
    const k = key();
    const rows = [{ userId: uniq("I"), phoneNumber: "0812345678", referral: "R" }];
    const first = await submitBulk(staff1, rows, k);
    const second = await submitBulk(staff1, rows, k);
    expect(second.replayed).toBe(true);
    expect(second.batchId).toBe(first.batchId);
    expect(second.results).toEqual(first.results);
    const { rows: n } = await pool.query("select count(*)::int n from public.submission_attempts where batch_id = $1", [
      first.batchId,
    ]);
    expect(n[0].n).toBe(1);
  });

  it("rejects a changed payload with the same key (phone included in hash)", async () => {
    const k = key();
    const u = uniq("H");
    await submitBulk(staff1, [{ userId: u, phoneNumber: "0812345678", referral: "R" }], k);
    const e = await errorOf(submitBulk(staff1, [{ userId: u, phoneNumber: "0812345679", referral: "R" }], k));
    expect(e.message).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("concurrent requests with the same key create one batch", async () => {
    const k = key();
    const rows = [{ userId: uniq("C"), phoneNumber: "0812345678", referral: "R" }];
    const out = await Promise.all(Array.from({ length: 8 }, () => submitBulk(staff1, rows, k)));
    expect(new Set(out.map((o) => o.batchId)).size).toBe(1);
    expect(out.filter((o) => !o.replayed)).toHaveLength(1);
    const { rows: n } = await pool.query(
      "select count(*)::int n from public.submission_batches where staff_id = $1 and idempotency_key = $2",
      [staff1, k],
    );
    expect(n[0].n).toBe(1);
  });

  it("enforces the bulk limit setting and hard maximum of 500", async () => {
    const rows = Array.from({ length: 501 }, (_, i) => ({ userId: `L${i}`, phoneNumber: "0812345678", referral: "R" }));
    const e = await errorOf(submitBulk(staff1, rows));
    expect([e.message, e.detail]).toEqual(["INVALID_INPUT", "BATCH_TOO_LARGE"]);
    await setSetting("bulk_limit", 3);
    try {
      const e2 = await errorOf(submitBulk(staff1, rows.slice(0, 4)));
      expect(e2.detail).toBe("BATCH_TOO_LARGE");
    } finally {
      await setSetting("bulk_limit", 500);
    }
  });

  it("applies the database rate limit even for direct RPC calls", async () => {
    const u = await createUser({ name: "Rate" });
    await setSetting("submit_rate_per_minute", 2);
    try {
      await submit(u.id, uniq("RL"), "0812345678", "R");
      await submit(u.id, uniq("RL"), "0812345678", "R");
      const e = await errorOf(submit(u.id, uniq("RL"), "0812345678", "R"));
      expect(e.message).toBe("RATE_LIMIT_EXCEEDED");
    } finally {
      await setSetting("submit_rate_per_minute", 600);
    }
  });

  it("rejects malformed idempotency keys", async () => {
    const e = await errorOf(submit(staff1, uniq("K"), "0812345678", "R", "short"));
    expect([e.message, e.detail]).toEqual(["INVALID_INPUT", "IDEMPOTENCY_KEY_INVALID"]);
  });
});
