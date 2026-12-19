import { describe, expect, it } from "vitest";
import { errorMessage } from "@/lib/errors";
import { toPdf, toXlsx } from "@/lib/export";
import ExcelJS from "exceljs";

describe("errorMessage", () => {
  it("maps stable codes to localized text", () => {
    expect(errorMessage({ message: "qr_mismatch" })).toContain("QR");
    expect(errorMessage("duplicate_transaction", "ru")).toBe("Эта транзакция уже подтверждена");
  });
  it("never leaks raw database errors", () => {
    expect(errorMessage({ message: 'duplicate key value violates unique constraint "x"' })).toBe("Bunday yozuv allaqachon mavjud");
  });
});

const report = {
  title: "To‘lovlar", subtitle: "01.12.2026 — 19.12.2026",
  columns: [{ key: "name", label: "Mijoz" }, { key: "amount", label: "Summa", money: true }],
  rows: [{ name: "Ali Valiyev", amount: 50000 }, { name: "Олим", amount: 150000 }],
  totals: { name: "Jami", amount: 200000 },
};

describe("exports", () => {
  it("builds a readable xlsx", async () => {
    const buf = await toXlsx(report);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const values = wb.worksheets[0].getSheetValues().flat().filter(Boolean);
    expect(values).toContain("Ali Valiyev");
    expect(values).toContain("Олим");
  });
  it("builds a pdf with Cyrillic-capable fonts", async () => {
    const buf = await toPdf(report);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.length).toBeGreaterThan(1000);
  });
});
