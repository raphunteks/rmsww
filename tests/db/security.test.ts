import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createUser, errorOf, pool, setSetting, submit, uniq } from "./helpers";

let s1: string;
let s2: string;
let admin: string;
let s1Ref: { id: string; userId: string; phone: string };

beforeAll(async () => {
  await setSetting("submit_rate_per_minute", 600);
  s1 = (await createUser({ name: "Rina" })).id;
  s2 = (await createUser({ name: "Budi" })).id;
  admin = (await createUser({ name: "Kepala", role: "superadmin" })).id;
  const userId = uniq("SEC");
  await submit(s1, userId, "081277788899", "REFSEC");
  const { rows } = await pool.query("select id from public.referrals where user_id = $1", [userId]);
  s1Ref = { id: rows[0].id, userId, phone: "081277788899" };
});

afterAll(async () => {
  await setSetting("submit_rate_per_minute", 30);
  await pool.end();
});

describe("cross-staff isolation (RLS)", () => {
  it("staff cannot read another staff member's records or phone numbers", async () => {
    const direct = await as(s2, (c) => c.query("select * from public.referrals where id = $1", [s1Ref.id]));
    expect(direct.rowCount).toBe(0);
    const byPhone = await as(s2, (c) => c.query("select * from public.list_referrals($1)", [s1Ref.phone]));
    expect(byPhone.rowCount).toBe(0);
    const scoped = await as(s2, (c) => c.query("select * from public.list_referrals(null, 'all', $1)", [s1]));
    expect(scoped.rowCount).toBe(0);
    const own = await as(s1, (c) => c.query("select phone_number from public.list_referrals($1)", [s1Ref.userId]));
    expect(own.rows[0].phone_number).toBe("081277788899");
  });

  it("staff see only their own profile, attempts and batches; no audit logs", async () => {
    const out = await as(s2, async (c) => ({
      profiles: (await c.query("select id from public.profiles")).rows.map((r) => r.id),
      attempts: (await c.query("select count(*)::int n from public.submission_attempts where staff_id <> $1", [s2])).rows[0].n,
      batches: (await c.query("select count(*)::int n from public.submission_batches where staff_id <> $1", [s2])).rows[0].n,
      audit: (await c.query("select count(*)::int n from public.audit_logs")).rows[0].n,
    }));
    expect(out.profiles).toEqual([s2]);
    expect(out.attempts).toBe(0);
    expect(out.batches).toBe(0);
    expect(out.audit).toBe(0);
  });

  it("dashboard statistics are scoped for staff even when another staff id is passed", async () => {
    const stats = await as(s2, (c) => c.query("select public.get_dashboard_stats($1) s", [s1]));
    expect(stats.rows[0].s.activeRecords).toBe(0);
    const perf = await as(s2, (c) => c.query("select staff_id from public.get_staff_performance(current_date - 7, current_date)"));
    expect(perf.rows.map((r) => r.staff_id)).toEqual([s2]);
  });

  it("superadmin reads all records", async () => {
    const r = await as(admin, (c) => c.query("select phone_number from public.referrals where id = $1", [s1Ref.id]));
    expect(r.rows[0].phone_number).toBe("081277788899");
  });
});

describe("no direct writes, no escalation", () => {
  it.each([
    ["insert referral", "insert into public.referrals (user_id, phone_number, referral_code, created_by, owner_id) values ('Z','0812345678','Z', auth.uid(), auth.uid())"],
    ["update referral", "update public.referrals set owner_id = auth.uid()"],
    ["delete referral", "delete from public.referrals"],
    ["promote self", "update public.profiles set role = 'superadmin' where id = auth.uid()"],
    ["insert audit", "insert into public.audit_logs (action, entity_type) values ('x','y')"],
    ["update settings", "update public.app_settings set value = '1'"],
  ])("denies %s for authenticated staff", async (_label, sql) => {
    const e = await errorOf(as(s1, (c) => c.query(sql)));
    expect(e.code).toBe("42501");
  });

  it.each([
    ["admin_update_referral", "select public.admin_update_referral($1, 'A', '0812345678', 'B')"],
    ["admin_soft_delete_referral", "select public.admin_soft_delete_referral($1)"],
    ["admin_transfer_referral", "select public.admin_transfer_referral($1, auth.uid())"],
    ["admin_update_profile", "select public.admin_update_profile(auth.uid(), 'X', 'superadmin', true)"],
    ["admin_update_setting", "select public.admin_update_setting('page_size', '50')"],
    ["admin_log_event", "select public.admin_log_event('export.report', 'report', null)"],
  ])("staff calling %s directly gets FORBIDDEN", async (_label, sql) => {
    const params = sql.includes("$1") ? [s1Ref.id] : [];
    const e = await errorOf(as(s1, (c) => c.query(sql, params)));
    expect(e.message).toBe("FORBIDDEN");
  });

  it("update_own_profile changes only the name", async () => {
    await as(s2, (c) => c.query("select public.update_own_profile('Budi Santoso')"));
    const { rows } = await pool.query("select full_name, role from public.profiles where id = $1", [s2]);
    expect(rows[0]).toEqual({ full_name: "Budi Santoso", role: "staff" });
  });

  it("user metadata cannot set the role at signup", async () => {
    const u = await createUser({ name: "Meta" }); // helper injects role=superadmin into metadata
    const { rows } = await pool.query("select role from public.profiles where id = $1", [u.id]);
    expect(rows[0].role).toBe("staff");
  });

  it("anon cannot read data or submit", async () => {
    const e1 = await errorOf(as(null, (c) => c.query("select * from public.referrals"), "anon"));
    expect(e1.code).toBe("42501");
    const e2 = await errorOf(as(null, (c) => c.query("select public.submit_referral('a','0812345678','b','k_anon_12345')"), "anon"));
    expect(e2.code).toBe("42501");
  });

  it("authenticated users cannot call bootstrap functions", async () => {
    const e = await errorOf(as(s1, (c) => c.query("select public.bootstrap_superadmin(auth.uid(), 'x')")));
    expect(e.code).toBe("42501");
  });

  it("no PUBLIC execute on SECURITY DEFINER functions", async () => {
    const { rows } = await pool.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','private') and p.prosecdef
        and has_function_privilege('anon', p.oid, 'execute')`);
    expect(rows).toEqual([]);
  });

  it("every SECURITY DEFINER function pins search_path", async () => {
    const { rows } = await pool.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','private') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows).toEqual([]);
  });
});

describe("inactive accounts", () => {
  it("an inactive user with a valid session reads nothing and cannot submit", async () => {
    const u = await createUser({ name: "Nonaktif" });
    await submit(u.id, uniq("IN"), "0812345678", "R");
    await pool.query("update public.profiles set is_active = false where id = $1", [u.id]);
    const r = await as(u.id, (c) => c.query("select count(*)::int n from public.referrals"));
    expect(r.rows[0].n).toBe(0);
    const e = await errorOf(submit(u.id, uniq("IN"), "0812345678", "R"));
    expect(e.message).toBe("ACCOUNT_INACTIVE");
    const access = await as(u.id, (c) => c.query("select is_active from public.get_my_access()"));
    expect(access.rows[0].is_active).toBe(false);
  });

  it("a deactivated superadmin loses admin powers immediately", async () => {
    const a2 = await createUser({ name: "Admin Dua", role: "superadmin" });
    await pool.query("update public.profiles set is_active = false where id = $1", [a2.id]);
    const e = await errorOf(as(a2.id, (c) => c.query("select public.admin_soft_delete_referral($1)", [s1Ref.id])));
    expect(e.message).toBe("ACCOUNT_INACTIVE");
  });
});

describe("superadmin operations", () => {
  it("edits phone without touching pair uniqueness, and rejects edits into an existing pair", async () => {
    await as(admin, (c) => c.query("select public.admin_update_referral($1, $2, '0000123456', 'REFSEC')", [s1Ref.id, s1Ref.userId]));
    const { rows } = await pool.query("select phone_number from public.referrals where id = $1", [s1Ref.id]);
    expect(rows[0].phone_number).toBe("0000123456");

    const other = uniq("OT");
    await submit(s2, other, "0812345678", "REFOT");
    const e = await errorOf(
      as(admin, (c) => c.query("select public.admin_update_referral($1, $2, '0812345678', 'refot')", [s1Ref.id, ` ${other.toLowerCase()}`])),
    );
    expect(e.message).toBe("DUPLICATE_REFERRAL");
    const bad = await errorOf(as(admin, (c) => c.query("select public.admin_update_referral($1, 'A', '08-12', 'B')", [s1Ref.id])));
    expect([bad.message, bad.detail]).toEqual(["INVALID_INPUT", "PHONE_INVALID"]);
  });

  it("transfers ownership: creator stays immutable, history is audited, visibility follows owner", async () => {
    const userId = uniq("TR");
    await submit(s1, userId, "0812345678", "REFTR");
    const { rows } = await pool.query("select id from public.referrals where user_id = $1", [userId]);
    const id = rows[0].id;
    await as(admin, (c) => c.query("select public.admin_transfer_referral($1, $2)", [id, s2]));

    const seenByNew = await as(s2, (c) => c.query("select created_by_name, owner_id from public.list_referrals($1)", [userId]));
    expect(seenByNew.rows[0]).toMatchObject({ created_by_name: "Rina", owner_id: s2 });
    const seenByOld = await as(s1, (c) => c.query("select id from public.referrals where id = $1", [id]));
    expect(seenByOld.rowCount).toBe(0);

    const { rows: r2 } = await pool.query("select created_by from public.referrals where id = $1", [id]);
    expect(r2[0].created_by).toBe(s1);
    const ce = await errorOf(pool.query("update public.referrals set created_by = $2 where id = $1", [id, s2]));
    expect(ce.message).toBe("IMMUTABLE_FIELD");

    await as(admin, (c) => c.query("select public.admin_soft_delete_referral($1)", [id]));
    const audit = await as(admin, (c) =>
      c.query("select action from public.audit_logs where entity_type = 'referral' and entity_id = $1 order by id", [id]),
    );
    expect(audit.rows.map((r) => r.action)).toEqual(["referral.transferred", "referral.soft_deleted"]);
  });

  it("audit logs are append-only, even for the table owner", async () => {
    const e1 = await errorOf(pool.query("update public.audit_logs set action = 'x'"));
    expect(e1.message).toBe("AUDIT_LOG_IMMUTABLE");
    const e2 = await errorOf(pool.query("delete from public.audit_logs"));
    expect(e2.message).toBe("AUDIT_LOG_IMMUTABLE");
  });

  it("protects the last active superadmin and forbids self role changes", async () => {
    const self = await errorOf(as(admin, (c) => c.query("select public.admin_update_profile($1, 'Kepala', 'staff', true)", [admin])));
    expect(self.message).toBe("FORBIDDEN");

    const { rows: others } = await pool.query(
      "select id from public.profiles where role = 'superadmin' and is_active and id <> $1", [admin]);
    for (const r of others) await pool.query("update public.profiles set is_active = false where id = $1", [r.id]);
    const other = await createUser({ name: "Calon", role: "superadmin" });
    try {
      // Two superadmins demote each other at the same time: exactly one may win.
      const outcomes = await Promise.allSettled([
        as(admin, (c) => c.query("select public.admin_update_profile($1, 'Calon', 'staff', true)", [other.id])),
        as(other.id, (c) => c.query("select public.admin_update_profile($1, 'Kepala', 'staff', true)", [admin])),
      ]);
      const ok = outcomes.filter((o) => o.status === "fulfilled");
      const failed = outcomes.filter((o): o is PromiseRejectedResult => o.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(["LAST_SUPERADMIN", "FORBIDDEN"]).toContain(failed[0]!.reason.message);
      const { rows } = await pool.query("select count(*)::int n from public.profiles where role = 'superadmin' and is_active");
      expect(rows[0].n).toBe(1);
    } finally {
      await pool.query("update public.profiles set role = 'superadmin', is_active = true where id = $1", [admin]);
      await pool.query("update public.profiles set is_active = false where id = $1", [other.id]);
    }
  });

  it("validates settings", async () => {
    const bad = await errorOf(as(admin, (c) => c.query("select public.admin_update_setting('timezone', '\"Mars/Base\"')")));
    expect(bad.detail).toBe("TIMEZONE_INVALID");
    const bad2 = await errorOf(as(admin, (c) => c.query("select public.admin_update_setting('bulk_limit', '501')")));
    expect(bad2.detail).toBe("NUMBER_OUT_OF_RANGE");
    await as(admin, (c) => c.query("select public.admin_update_setting('page_size', '50')"));
    await as(admin, (c) => c.query("select public.admin_update_setting('page_size', '25')"));
  });

  it("bootstrap refuses a second superadmin", async () => {
    const u = await createUser({ name: "Penyusup" });
    const e = await errorOf(as(null, (c) => c.query("select public.bootstrap_superadmin($1, 'X')", [u.id]), "service_role"));
    expect(e.message).toBe("ALREADY_BOOTSTRAPPED");
  });
});

describe("reporting boundaries (WITA)", () => {
  it("counts an attempt at 00:30 WITA on the WITA day, not the UTC day", async () => {
    const u = await createUser({ name: "Jam" });
    await pool.query(
      "insert into public.submission_attempts (staff_id, row_number, status, created_at) values ($1, 1, 'accepted', '2026-03-09 16:30:00+00')",
      [u.id],
    );
    const { rows } = await as(u.id, (c) =>
      c.query("select day::text, accepted::int from public.get_submission_trend('2026-03-09', '2026-03-10', $1)", [u.id]),
    );
    expect(rows).toEqual([
      { day: "2026-03-09", accepted: 0 },
      { day: "2026-03-10", accepted: 1 },
    ]);
  });
});
