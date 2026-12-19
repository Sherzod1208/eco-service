import { describe, expect, it } from "vitest";
import { addDays, daysBetween, formatMoney, monthStart, normalizePhone, shiftDate, tashkentToday } from "@/lib/format";

describe("dates in Asia/Tashkent", () => {
  it("tashkentToday uses UTC+5", () => {
    expect(tashkentToday(new Date("2026-12-19T19:30:00Z"))).toBe("2026-12-20"); // 00:30 Tashkent
    expect(tashkentToday(new Date("2026-12-19T18:59:00Z"))).toBe("2026-12-19");
  });
  it("night shift after midnight belongs to the previous day", () => {
    expect(shiftDate(new Date("2026-12-19T17:00:00Z"))).toBe("2026-12-19"); // 22:00
    expect(shiftDate(new Date("2026-12-19T21:30:00Z"))).toBe("2026-12-19"); // 02:30 next day
    expect(shiftDate(new Date("2026-12-20T07:30:00Z"))).toBe("2026-12-20"); // 12:30
  });
  it("date arithmetic", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysBetween("2026-12-01", "2026-12-31")).toBe(30);
    expect(monthStart("2026-12-19")).toBe("2026-12-01");
  });
});

describe("formatting", () => {
  it("money in UZS", () => {
    expect(formatMoney(1250000)).toBe("1 250 000 so‘m");
    expect(formatMoney(50000, "ru")).toBe("50 000 сум");
  });
  it("normalizes Uzbek phone numbers", () => {
    expect(normalizePhone("+998 90 123-45-67")).toBe("+998901234567");
    expect(normalizePhone("901234567")).toBe("+998901234567");
    expect(normalizePhone("12345")).toBeNull();
  });
});
