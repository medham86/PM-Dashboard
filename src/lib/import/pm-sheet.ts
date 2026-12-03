import ExcelJS from "exceljs";
import type { FinalStatus, PackageStatus, VisitMode } from "@prisma/client";
import type { Key } from "@/lib/i18n/dict";
import { cellText, parseDate, parseMonth, parseVisit } from "./normalize";

export interface ParsedPmRow {
  rowNumber: number;
  code: string;
  nfmRegion: string;
  subRegion: string;
  priority: string | null;
  siteClass: string | null;
  powerType: string | null;
  hasGenerator: boolean;
  prevPmDate: Date | null;
  currentPmDate: Date | null;
  plannedMonth: Date | null;
  l1VisitDate: Date | null;
  l1VisitMode: VisitMode | null;
  vfVisitDate: Date | null;
  vfVisitMode: VisitMode | null;
  packageDate: Date | null;
  packageWeek: number | null;
  packageStatus: PackageStatus | null;
  finalStatus: FinalStatus | null;
  raw: Record<string, string>;
}
export interface RowError { row: number; key: Key; code?: string }

const FINAL: Record<string, FinalStatus> = {
  accepted: "ACCEPTED", rejected: "REJECTED", "pipeline l1": "PIPELINE_L1", "pipeline nfm": "PIPELINE_NFM",
};

// Header matching is by name, not position, so extra or reordered columns are fine.
const RULES = [
  ["code", /^site$/], ["nfmRegion", /nfm\s*region/], ["subRegion", /sub\s*region/],
  ["priority", /^priority/], ["siteClass", /hub/], ["power", /^power/],
  ["l1Planned", /l1\s*planned/], ["l1Visited", /l1\s*visited/], ["vfVisited", /vf\s*visited/],
  ["packageDate", /package\s*date/], ["packageWeek", /package\s*week/],
  ["packageStatus", /package\s*status/], ["finalStatus", /final\s*status/],
] as const;
type Field = (typeof RULES)[number][0];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const fyOf = (s: string) => {
  const m = /fy\s*(\d{2})\s*-\s*(\d{2})/i.exec(s);
  return m ? `FY${m[1]}-${m[2]}` : null;
};

export async function parsePmWorkbook(buf: Buffer, fiscalYear: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);

  for (const ws of wb.worksheets) {
    // find the header row (first 15 rows)
    let headerRow = 0;
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !headerRow; r++) {
      const texts = (ws.getRow(r).values as ExcelJS.CellValue[]).map((v) => norm(cellText(v)));
      if (texts.some((t) => /^site$/.test(t)) && texts.some((t) => /final\s*status/.test(t))) headerRow = r;
    }
    if (!headerRow) continue;

    const cols: Partial<Record<Field, number>> = {};
    const lastPm: { col: number; fy: string | null }[] = [];
    const headers: Record<number, string> = {};
    ws.getRow(headerRow).eachCell((cell, c) => {
      const t = norm(cellText(cell.value));
      headers[c] = cellText(cell.value).replace(/\s+/g, " ");
      if (/last\s*pm/.test(t)) lastPm.push({ col: c, fy: fyOf(t) });
      else for (const [f, re] of RULES) if (!(f in cols) && re.test(t)) { cols[f] = c; break; }
    });

    const currentCol = lastPm.find((l) => l.fy === fiscalYear)?.col;
    const prevCol = lastPm.find((l) => l.fy !== fiscalYear)?.col;
    const get = (row: ExcelJS.Row, f: Field) => (cols[f] ? row.getCell(cols[f]!).value : undefined);

    const rows: ParsedPmRow[] = [];
    const errors: RowError[] = [];
    const seen = new Set<string>();

    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const code = cellText(get(row, "code"));
      if (!code) continue;
      const nfmRegion = cellText(get(row, "nfmRegion"));
      const subRegion = cellText(get(row, "subRegion"));
      if (!nfmRegion || !subRegion) { errors.push({ row: r, key: "err_region_empty", code }); continue; }
      if (seen.has(code)) { errors.push({ row: r, key: "err_duplicate", code }); continue; }
      seen.add(code);

      const l1 = parseVisit(get(row, "l1Visited"));
      const vf = parseVisit(get(row, "vfVisited"));
      const power = cellText(get(row, "power"));
      const pkg = cellText(get(row, "packageStatus")).toUpperCase();
      const week = /(\d+)/.exec(cellText(get(row, "packageWeek")));
      const raw: Record<string, string> = {};
      for (const [c, name] of Object.entries(headers)) raw[name] = cellText(row.getCell(+c).value);

      rows.push({
        rowNumber: r, code, nfmRegion, subRegion,
        priority: cellText(get(row, "priority")) || null,
        siteClass: cellText(get(row, "siteClass")) || null,
        powerType: power || null,
        hasGenerator: /generator/i.test(power),
        prevPmDate: prevCol ? parseDate(row.getCell(prevCol).value) : null,
        currentPmDate: currentCol ? parseDate(row.getCell(currentCol).value) : null,
        plannedMonth: parseMonth(get(row, "l1Planned")),
        l1VisitDate: l1.date, l1VisitMode: l1.mode,
        vfVisitDate: vf.date, vfVisitMode: vf.mode,
        packageDate: parseDate(get(row, "packageDate")),
        packageWeek: week ? +week[1] : null,
        packageStatus: pkg === "OK" ? "OK" : pkg === "NOK" ? "NOK" : null,
        finalStatus: FINAL[norm(cellText(get(row, "finalStatus")))] ?? null,
        raw,
      });
    }
    return { rows, errors, sheet: ws.name };
  }
  return { rows: [], errors: [{ row: 0, key: "err_no_header" as Key }], sheet: "" };
}
