import { describe, expect, it } from "vitest";
import { FALLBACK_TZ, isValidTimeZone, normalizeTimeZone } from "@/lib/timezone";
import { dayStartUtc, formatDateTime, todayIn, tzLabel } from "@/lib/format";

describe("device time zone cookie", () => {
  it("accepts real IANA zones", () => {
    expect(normalizeTimeZone("Asia/Jakarta")).toBe("Asia/Jakarta");
    expect(normalizeTimeZone("America/Argentina/Buenos_Aires")).toBe("America/Argentina/Buenos_Aires");
    expect(normalizeTimeZone("Asia%2FTokyo")).toBe("Asia/Tokyo");
  });

  it("falls back to Asia/Makassar when missing or invalid", () => {
    expect(FALLBACK_TZ).toBe("Asia/Makassar");
    expect(normalizeTimeZone(undefined)).toBe(FALLBACK_TZ);
    expect(normalizeTimeZone("")).toBe(FALLBACK_TZ);
    expect(normalizeTimeZone("Mars/Olympus")).toBe(FALLBACK_TZ);
    expect(normalizeTimeZone("Asia/Jakarta; path=/")).toBe(FALLBACK_TZ);
    expect(normalizeTimeZone("%E0%A4%A")).toBe(FALLBACK_TZ);
    expect(normalizeTimeZone("x".repeat(65))).toBe(FALLBACK_TZ);
    expect(isValidTimeZone("<script>")).toBe(false);
  });
});

describe("display follows the device zone, storage stays UTC", () => {
  const iso = "2026-12-25T01:30:00.000Z"; // one stored UTC instant

  it("formats the same instant per zone", () => {
    expect(formatDateTime(iso, "Asia/Jakarta")).toBe("25 Des 2026, 08.30 WIB");
    expect(formatDateTime(iso, "Asia/Makassar")).toBe("25 Des 2026, 09.30 WITA");
    expect(formatDateTime(iso, "Asia/Jayapura")).toBe("25 Des 2026, 10.30 WIT");
    expect(formatDateTime(iso, "Europe/London")).toBe("25 Des 2026, 01.30 UTC");
    expect(formatDateTime(iso, "America/New_York")).toBe("24 Des 2026, 20.30 UTC−5");
    expect(formatDateTime(iso, "Asia/Kolkata")).toBe("25 Des 2026, 07.00 UTC+5.30");
  });

  it("labels follow daylight saving", () => {
    expect(tzLabel("America/New_York", Date.parse("2026-07-01T12:00:00Z"))).toBe("UTC−4");
    expect(tzLabel("Europe/Berlin", Date.parse("2026-01-15T12:00:00Z"))).toBe("UTC+1");
  });

  it("day boundaries are computed in the viewer's zone", () => {
    expect(dayStartUtc("2026-03-10", "Asia/Jakarta")).toBe("2026-03-09T17:00:00.000Z");
    expect(dayStartUtc("2026-03-10", "Asia/Jayapura")).toBe("2026-03-09T15:00:00.000Z");
    expect(todayIn("Asia/Jakarta")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
