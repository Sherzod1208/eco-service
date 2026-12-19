import "server-only";
import path from "node:path";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

export type Column = { key: string; label: string; width?: number; money?: boolean };
export type Report = { title: string; subtitle?: string; columns: Column[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> };

export async function toXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ECO SERVICE";
  const ws = wb.addWorksheet(r.title.slice(0, 30));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  if (r.subtitle) ws.addRow([r.subtitle]).font = { italic: true, color: { argb: "FF5D7068" } };
  ws.addRow([]);
  const header = ws.addRow(r.columns.map((c) => c.label));
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102C25" } };
  });
  for (const row of r.rows) ws.addRow(r.columns.map((c) => row[c.key] ?? ""));
  if (r.totals) ws.addRow(r.columns.map((c) => r.totals?.[c.key] ?? "")).font = { bold: true };
  r.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width ?? 18;
    if (c.money) col.numFmt = "#,##0";
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const FONT = path.join(process.cwd(), "src/assets/fonts/DejaVuSans.ttf");
const FONT_BOLD = path.join(process.cwd(), "src/assets/fonts/DejaVuSans-Bold.ttf");

export function toPdf(r: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const landscape = r.columns.length > 5;
    const doc = new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", margin: 36, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("r", FONT);
    doc.registerFont("b", FONT_BOLD);

    doc.rect(0, 0, doc.page.width, 64).fill("#102C25");
    doc.fill("#A9E86C").font("b").fontSize(16).text("ECO SERVICE", 36, 20);
    doc.fill("#FFFFFF").font("r").fontSize(9).text("Chiqindini eshigingizdan olib ketamiz", 36, 40);
    doc.fill("#0f1f1a").font("b").fontSize(13).text(r.title, 36, 84);
    if (r.subtitle) doc.font("r").fontSize(9).fill("#5d7068").text(r.subtitle);
    doc.moveDown(0.8);

    const usable = doc.page.width - 72;
    const weights = r.columns.map((c) => c.width ?? 18);
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / sum) * usable);
    const fmt = (v: unknown, c: Column) => (c.money && typeof v === "number" ? new Intl.NumberFormat("ru-RU").format(v).replace(/\u00a0/g, " ") : String(v ?? ""));

    const drawRow = (vals: string[], bold: boolean, fill?: string) => {
      const h = 18;
      if (doc.y + h > doc.page.height - 40) doc.addPage();
      const y = doc.y;
      if (fill) doc.rect(36, y, usable, h).fill(fill);
      let x = 36;
      vals.forEach((v, i) => {
        doc.fill(fill === "#102C25" ? "#FFFFFF" : "#0f1f1a").font(bold ? "b" : "r").fontSize(8)
          .text(v, x + 3, y + 5, { width: widths[i] - 6, height: h - 4, ellipsis: true, lineBreak: false });
        x += widths[i];
      });
      doc.y = y + h;
      doc.x = 36;
    };
    drawRow(r.columns.map((c) => c.label), true, "#102C25");
    r.rows.forEach((row, i) => drawRow(r.columns.map((c) => fmt(row[c.key], c)), false, i % 2 ? "#F4F7F5" : undefined));
    if (r.totals) drawRow(r.columns.map((c) => fmt(r.totals?.[c.key], c)), true, "#E8F5D8");

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.font("r").fontSize(7).fill("#8ba79b").text(
        `${new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", dateStyle: "short", timeStyle: "short" }).format(new Date())} · ${i + 1}/${range.count}`,
        36, doc.page.height - 28, { width: usable, align: "right", lineBreak: false });
    }
    doc.end();
  });
}
