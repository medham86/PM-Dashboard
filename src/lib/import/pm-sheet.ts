import ExcelJS from "exceljs";
import type { FinalStatus, PackageStatus, VisitMode } from "@prisma/client";
import { db } from "@/lib/db";
import type { Key } from "@/lib/i18n/dict";
import { cellText, parseDate, parseMonth, parseVisit } from "./normalize";
import { splitAuditors, joinAuditors, nameKeyOf } from "@/lib/auditors";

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
  pmQi: number | null;
  nfmAuditor: string | null;
  pkgIssueDetails: string | null;
  nfmSnag: string | null;
  raw: Record<string, string>;
}
export interface RowError { row: number; key: Key; code?: string }
export interface RowWarning { row: number; key: Key; code?: string; details?: string }

export type ParsedPresent = {
  prevPmDate: boolean;
  currentPmDate: boolean;
  l1Planned: boolean;
  l1Visited: boolean;
  vfVisited: boolean;
  packageDate: boolean;
  packageWeek: boolean;
  packageStatus: boolean;
  finalStatus: boolean;
  pmQi: boolean;
  nfmAuditor: boolean;
  pkgIssueDetails: boolean;
  nfmSnag: boolean;
};

const FINAL: Record<string, FinalStatus> = {
  accepted: "ACCEPTED", rejected: "REJECTED", "pipeline l1": "PIPELINE_L1", "pipeline nfm": "PIPELINE_NFM",
};

const RULES = [
  ["code", /^site$/],
  ["nfmRegion", /nfm\s*region/],
  ["subRegion", /sub\s*region/],
  ["priority", /^priority$/],
  ["siteClass", /hub|hc|lc/],
  ["power", /^power/],
  ["l1Planned", /l1\s*planned/],
  ["l1Visited", /l1\s*visited/],
  ["vfVisited", /vf\s*visited/],
  ["packageDate", /package\s*date/],
  ["packageWeek", /package\s*week/],
  ["packageStatus", /package\s*status/],
  ["finalStatus", /final\s*status/],
  ["pmQi", /pm-?\s*qi/],
  ["nfmAuditor", /nfm\s*auditor/],
  ["pkgIssueDetails", /pkg\s*issue/],
  ["nfmSnag", /nfm\s*snag/],
] as const;
type Field = (typeof RULES)[number][0];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const fyOf = (s: string) => {
  const m = /fy\s*(\d{2})\s*-\s*(\d{2})/i.exec(s);
  return m ? `FY${m[1]}-${m[2]}` : null;
};

function parsePmQi(v: ExcelJS.CellValue | undefined): { value: number | null; warn: boolean } {
  if (v == null || v === "") return { value: null, warn: false };
  if (typeof v === "number" && Number.isFinite(v)) {
    const n = v > 1 && v <= 100 && !Number.isInteger(v * 10) && String(v).includes(".") ? v : v <= 1 ? v * 100 : v;
    if (n < 0 || n > 100) return { value: null, warn: true };
    return { value: n, warn: false };
  }
  const raw = cellText(v);
  if (!raw || /^n\/?a$/i.test(raw) || raw === "-") return { value: null, warn: false };
  const cleaned = raw.replace("%", "").replace(/\s+/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return { value: null, warn: true };
  if (n < 0 || n > 100) return { value: null, warn: true };
  return { value: n, warn: false };
}

function capText(s: string): { text: string; truncated: boolean } {
  const t = s.replace(/\r\n/g, "\n");
  if (t.length <= 5000) return { text: t, truncated: false };
  return { text: t.slice(0, 5000), truncated: true };
}

export async function parsePmWorkbook(buf: Buffer, fiscalYear: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);

  for (const ws of wb.worksheets) {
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

    const present: ParsedPresent = {
      prevPmDate: prevCol != null,
      currentPmDate: currentCol != null,
      l1Planned: cols.l1Planned != null,
      l1Visited: cols.l1Visited != null,
      vfVisited: cols.vfVisited != null,
      packageDate: cols.packageDate != null,
      packageWeek: cols.packageWeek != null,
      packageStatus: cols.packageStatus != null,
      finalStatus: cols.finalStatus != null,
      pmQi: cols.pmQi != null,
      nfmAuditor: cols.nfmAuditor != null,
      pkgIssueDetails: cols.pkgIssueDetails != null,
      nfmSnag: cols.nfmSnag != null,
    };

    const rows: ParsedPmRow[] = [];
    const errors: RowError[] = [];
    const warnings: RowWarning[] = [];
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

      const qi = cols.pmQi ? parsePmQi(row.getCell(cols.pmQi).value) : { value: null, warn: false };
      if (qi.warn) warnings.push({ row: r, key: "warn_pmqi_range", code });
      const audRaw = cols.nfmAuditor ? cellText(row.getCell(cols.nfmAuditor).value) : "";
      const issRaw = cols.pkgIssueDetails ? cellText(row.getCell(cols.pkgIssueDetails).value) : "";
      const snagRaw = cols.nfmSnag ? cellText(row.getCell(cols.nfmSnag).value) : "";
      const audC = capText(audRaw);
      const issC = capText(issRaw);
      const snagC = capText(snagRaw);
      if (audC.truncated || issC.truncated || snagC.truncated) warnings.push({ row: r, key: "warn_text_truncated", code });

      // Canonicalize auditors if column present
      let nfmAuditorOut: string | null = null;
      if (cols.nfmAuditor) {
        if (audRaw) {
          const tokens = splitAuditors(audRaw);
          const allAuditors = await db.nfmAuditor.findMany({ where: { active: true } });
          const nameByKey = new Map<string, string>();
          for (const a of allAuditors) nameByKey.set(a.nameKey, a.name);
          const out: string[] = [];
          const unknown: string[] = [];
          for (const tkn of tokens) {
            const k = nameKeyOf(tkn);
            if (k && nameByKey.has(k)) out.push(nameByKey.get(k)!);
            else { out.push(tkn); if (tkn) unknown.push(tkn); }
          }
          nfmAuditorOut = joinAuditors(out) || null;
          if (unknown.length) warnings.push({ row: r, key: "warn_auditor_not_in_list", code, details: unknown.join(", ") });
        } else {
          nfmAuditorOut = null; // empty cell: keep null but present flag will control upsert
        }
      }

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
        pmQi: qi.value,
        nfmAuditor: cols.nfmAuditor ? nfmAuditorOut : null,
        pkgIssueDetails: issRaw ? issC.text : null,
        nfmSnag: snagRaw ? snagC.text : null,
        raw,
      });
    }
    return { rows, errors, warnings, sheet: ws.name, present };
  }
  return { rows: [], errors: [{ row: 0, key: "err_no_header" as Key }], warnings: [], sheet: "", present: null };
}

