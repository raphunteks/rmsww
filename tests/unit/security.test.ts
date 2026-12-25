import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("recovery token (password reset proof)", () => {
  beforeAll(() => {
    process.env.SESSION_SECRET = "rms_unit_test_secret_only";
  });

  it("verifies only for the same user, before expiry, with an intact MAC", async () => {
    const { issueRecoveryToken, verifyRecoveryToken } = await import("@/lib/auth/recovery");
    const uid = "0b9e4bef-a2a3-41bd-b83d-126fc1cf2d5a";
    const { value } = issueRecoveryToken(uid);
    expect(verifyRecoveryToken(value, uid)).toBe(true);
    expect(verifyRecoveryToken(value, "11111111-1111-1111-1111-111111111111")).toBe(false);
    const [u, exp, mac] = value.split(".") as [string, string, string];
    expect(verifyRecoveryToken(`${u}.${Number(exp) + 999}.${mac}`, uid)).toBe(false); // extended expiry
    expect(verifyRecoveryToken(`${u}.${exp}.${mac.slice(0, -2)}xx`, uid)).toBe(false);
    expect(verifyRecoveryToken(`${u}.1.${mac}`, uid)).toBe(false);
    expect(verifyRecoveryToken(undefined, uid)).toBe(false);
  });
});

describe("look-alike keys (client mirror of the database policy)", () => {
  it("allows only printable ASCII in keys", async () => {
    const { textFieldError, normalizeKey } = await import("@/lib/validation/referral");
    expect(textFieldError("USER_ID", "ABC\u200b")).toBe("USER_ID_INVALID");
    expect(textFieldError("USER_ID", "A\u00a0B")).toBe("USER_ID_INVALID");
    expect(textFieldError("REFERRAL", "R\ufeff")).toBe("REFERRAL_INVALID");
    expect(normalizeKey("ＡＢＣ１２")).toBe("ABC12");
    expect(normalizeKey("  victim   user ")).toBe("VICTIM USER");
    expect(textFieldError("USER_ID", "\u0406VAN")).toBe("USER_ID_INVALID"); // Cyrillic І
    expect(textFieldError("USER_ID", "ürün")).toBe("USER_ID_INVALID");
    expect(textFieldError("USER_ID", "USER-001 /a_b~")).toBeNull();
  });
});
