import type ExcelJS from "exceljs";
import type { VisitMode } from "@prisma/client";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y < 100 ? 2000 + y : y, m, d));

/** Any Excel cell (number, Date, rich text, formula result) as trimmed text. */
export function cellText(v: ExcelJS.CellValue | undefined): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as any;
    if (o.result != null) return cellText(o.result);
    if (Array.isArray(o.richText)) return o.richText.map((t: any) => t.text).join("").trim();
    if (o.text != null) return String(o.text).trim();
    return "";
  }
  return String(v).trim();
}

/** "12/Oct/26", "4/Feb/26" or a real Excel date -> UTC date. Anything else -> null. */
export function parseDate(v: ExcelJS.CellValue | undefined): Date | null {
  if (v instanceof Date) return utc(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate());
  const m = /^(\d{1,2})[\/\- ]([A-Za-z]{3})[A-Za-z]*[\/\- ](\d{2,4})$/.exec(cellText(v));
  if (!m) return null;
  const mi = MONTHS.indexOf(m[2].toLowerCase());
  return mi < 0 ? null : utc(+m[3], mi, +m[1]);
}

/** "October/26" or a full date -> first day of that month. */
export function parseMonth(v: ExcelJS.CellValue | undefined): Date | null {
  const m = /^([A-Za-z]{3})[A-Za-z]*[\/\- ](\d{2,4})$/.exec(cellText(v));
  if (m) {
    const mi = MONTHS.indexOf(m[1].toLowerCase());
    if (mi >= 0) return utc(+m[2], mi, 1);
  }
  const d = parseDate(v);
  return d ? utc(d.getUTCFullYear(), d.getUTCMonth(), 1) : null;
}

/** Visit cells hold a date, "Office Audit" (remote check), "Not Done FY26-27" or nothing. */
export function parseVisit(v: ExcelJS.CellValue | undefined): { date: Date | null; mode: VisitMode | null } {
  if (/office\s*audit/i.test(cellText(v))) return { date: null, mode: "OFFICE_AUDIT" };
  const date = parseDate(v);
  return { date, mode: date ? "SITE" : null };
}
