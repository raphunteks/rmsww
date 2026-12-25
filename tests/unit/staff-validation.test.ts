import { describe, expect, it, vi } from "vitest";
import {
  normalizeUsername,
  optionalEmailSchema,
  parseLoginIdentifier,
  usernameError,
  usernameFromEmail,
  usernameSchema,
} from "@/lib/validation/staff";

vi.mock("server-only", () => ({}));

describe("staff UserID (username) normalization and validation", () => {
  it("trims and lowercases", () => {
    expect(normalizeUsername("  Budi.Santoso_01 ")).toBe("budi.santoso_01");
    expect(usernameSchema.parse("  ADMIN-1 ")).toBe("admin-1");
  });

  it.each([
    ["abc", null],
    ["a.b_c-9", null],
    ["x".repeat(32), null],
    ["  Mixed.Case  ", null],
    ["", "USERNAME_REQUIRED"],
    ["   ", "USERNAME_REQUIRED"],
    [undefined, "USERNAME_REQUIRED"],
    ["ab", "USERNAME_INVALID"],
    ["x".repeat(33), "USERNAME_INVALID"],
    ["budi santoso", "USERNAME_INVALID"],
    ["budi@mail", "USERNAME_INVALID"],
    ["bùdi", "USERNAME_INVALID"],
    ["budi\u200b", "USERNAME_INVALID"],
  ])("usernameError(%j) -> %s", (value, expected) => {
    expect(usernameError(value)).toBe(expected);
    expect(usernameSchema.safeParse(value).success).toBe(expected === null);
  });

  it("derives a valid UserID from an email local part", () => {
    expect(usernameFromEmail("Admin.Utama+rms@perusahaan.id")).toBe("admin.utamarms");
    expect(usernameFromEmail("ab@x.id")).toBe("superadmin");
    expect(usernameFromEmail(`${"a".repeat(40)}@x.id`)).toBe("a".repeat(32));
  });
});

describe("optional email", () => {
  it("maps missing/blank to null and lowercases valid emails", () => {
    expect(optionalEmailSchema.parse(undefined)).toBeNull();
    expect(optionalEmailSchema.parse(null)).toBeNull();
    expect(optionalEmailSchema.parse("   ")).toBeNull();
    expect(optionalEmailSchema.parse(" Staff@Mail.COM ")).toBe("staff@mail.com");
    expect(optionalEmailSchema.safeParse("not-an-email").success).toBe(false);
  });
});

describe("login identifier", () => {
  it("routes by '@' and normalizes", () => {
    expect(parseLoginIdentifier(" Budi.S ")).toEqual({ kind: "username", value: "budi.s" });
    expect(parseLoginIdentifier("Budi@Mail.com")).toEqual({ kind: "email", value: "budi@mail.com" });
    expect(parseLoginIdentifier("")).toBeNull();
    expect(parseLoginIdentifier("no spaces allowed")).toBeNull();
    expect(parseLoginIdentifier("bad@")).toBeNull();
    expect(parseLoginIdentifier(null)).toBeNull();
  });
});

describe("staff schemas", () => {
  it("createStaffSchema accepts UserID without email", async () => {
    const { createStaffSchema, updateStaffSchema, deleteStaffSchema, staffInputError } = await import("@/lib/server/staff");
    const ok = createStaffSchema.parse({ fullName: " Budi ", username: " BUDI ", password: "Password123" });
    expect(ok).toEqual({ fullName: "Budi", username: "budi", email: null, password: "Password123" });
    expect(createStaffSchema.parse({ fullName: "B", username: "budi", email: "", password: "Password123" }).email).toBeNull();

    const bad = createStaffSchema.safeParse({ fullName: "B", username: "b u", password: "Password123" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(staffInputError(bad.error).detail).toBe("USERNAME_INVALID");
    const badMail = createStaffSchema.safeParse({ fullName: "B", username: "budi", email: "x", password: "Password123" });
    if (!badMail.success) expect(staffInputError(badMail.error).detail).toBe("EMAIL_INVALID");
    else throw new Error("expected failure");

    expect(updateStaffSchema.safeParse({ fullName: "B", username: "budi", role: "staff", isActive: true }).success).toBe(true);
    expect(deleteStaffSchema.safeParse({ ids: [], transferTo: "0b9e4bef-a2a3-41bd-b83d-126fc1cf2d5a" }).success).toBe(false);
    expect(
      deleteStaffSchema.safeParse({ ids: Array.from({ length: 101 }, () => "0b9e4bef-a2a3-41bd-b83d-126fc1cf2d5a"), transferTo: "0b9e4bef-a2a3-41bd-b83d-126fc1cf2d5a" }).success,
    ).toBe(false);
  });
});
