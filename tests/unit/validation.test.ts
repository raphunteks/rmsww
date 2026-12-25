import { describe, expect, it } from "vitest";
import { markInBatchDuplicates, normalizeKey, parseBulkText, phoneError, rowError, textFieldError } from "@/lib/validation/referral";
import { csvEscape, safeCell, toCsv } from "@/lib/csv";
import { addDays, dayStartUtc } from "@/lib/format";

describe("normalization (mirrors PostgreSQL)", () => {
  it("trims spaces and uppercases, keeps leading zeros", () => {
    expect(normalizeKey("  00abc ")).toBe("00ABC");
  });
});

describe("field validation", () => {
  it.each([
    ["081234567890", null],
    ["+6281234567890", null],
    [" 0812345678 ", null],
    ["08123abc", "PHONE_INVALID"],
    ["0812 3456", "PHONE_INVALID"],
    ["12345", "PHONE_INVALID"],
    ["1234567890123456", "PHONE_INVALID"],
    ["", "PHONE_REQUIRED"],
  ])("phone %j → %s", (v, code) => expect(phoneError(v)).toBe(code));

  it("rejects control chars, empty and >128", () => {
    expect(textFieldError("USER_ID", "a\u0007")).toBe("USER_ID_INVALID");
    expect(textFieldError("REFERRAL", "   ")).toBe("REFERRAL_REQUIRED");
    expect(textFieldError("USER_ID", "x".repeat(129))).toBe("USER_ID_TOO_LONG");
    expect(rowError({ userId: "A", phoneNumber: 812345678, referral: "B" })).toBe("PHONE_REQUIRED");
  });
});

describe("bulk parser", () => {
  it("parses rows, skips blank lines and header, keeps leading zeros, flags column count", () => {
    const rows = parseBulkText("UserID,Nomor HP,Referral\nUSER001,081234567890,REF001\n\nUSER002,0812,REF001\nA,B\nU3\t081234567891\tR3");
    expect(rows.map((r) => [r.row, r.userId, r.phoneNumber, r.error])).toEqual([
      [1, "USER001", "081234567890", null],
      [2, "USER002", "0812", "PHONE_INVALID"],
      [3, "A", "B", "COLUMN_COUNT"],
      [4, "U3", "081234567891", null],
    ]);
  });

  it("marks in-batch duplicates by normalized pair, first wins", () => {
    const rows = parseBulkText("a,0812345678,r\n A ,0899999999,R\nb,0812345678,r");
    expect([...markInBatchDuplicates(rows)]).toEqual([2]);
  });
});

describe("export safety", () => {
  it("neutralizes formula injection", () => {
    expect(safeCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(safeCell("+6281234")).toBe("'+6281234");
    expect(safeCell("@SUM")).toBe("'@SUM");
    expect(safeCell("0812")).toBe("0812");
    expect(csvEscape('a,"b"')).toBe('"a,""b"""');
    expect(toCsv(["x"], [["-1"]])).toBe("\uFEFFx\r\n'-1\r\n");
  });
});

describe("fallback (Asia/Makassar) day boundaries", () => {
  it("without a device zone, a day starts at 16:00 UTC the previous day", () => {
    expect(dayStartUtc("2026-03-10")).toBe("2026-03-09T16:00:00.000Z");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
