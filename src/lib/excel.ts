import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";

export type ExportRow = Prisma.WorkOrderGetPayload<{ include: { site: true } }>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FINAL_TEXT = { ACCEPTED: "Accepted", REJECTED: "Rejected", PIPELINE_L1: "Pipeline L1", PIPELINE_NFM: "Pipeline NFM" } as const;

export function prevFy(fy: string) {
  const m = /^FY(\d{2})-(\d{2})$/.exec(fy);
  if (!m) return "FY00-00";
  const p = (n: number) => String(n).padStart(2, "0");
  return `FY${p(+m[1] - 1)}-${p(+m[2] - 1)}`;
}

const visit = (d: Date | null, mode: string | null) => (mode === "OFFICE_AUDIT" ? "Office Audit" : d);
const month = (d: Date | null) => (d ? `${MONTHS[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}` : null);

/**
 * One workbook layout for both "export" and "template".
 * Headers are exactly what the importer looks for, so an exported file can be edited and re-uploaded.
 */
export async function buildPmWorkbook(rows: ExportRow[], fy: string, template: boolean) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("PM", { views: [{ state: "frozen", ySplit: 1 }] });

  const cols = [
    ["Site", 12], ["NFM Region", 16], ["Sub Region", 16], ["Priority", 10], ["HUB\\HC\\LC", 12], ["Power", 24],
    [`Last PM Date ${prevFy(fy)}`, 20], [`Last PM Date ${fy}`, 20], ["L1 Planned Date", 18],
    ["L1 Visited Date", 17], ["VF Visited Date", 17], ["Package Date", 15], ["Package Week", 14],
    ["Package Status", 15], ["Final Status", 16], ["PM-QI %", 12], ["NFM Auditor", 18],
    ["PKG Issue Details", 30], ["NFM Snag", 30],
  ] as const;
  ws.columns = cols.map(([header, width]) => ({ header, width }));

  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E8C" } };
    c.alignment = { vertical: "middle", horizontal: "center" };
  });

  for (const r of rows) {
    ws.addRow([
      r.siteCode, r.nfmRegion, r.subRegion, r.site.priority, r.site.siteClass, r.site.powerType,
      r.prevPmDate, r.currentPmDate, month(r.plannedMonth),
      visit(r.l1VisitDate, r.l1VisitMode), visit(r.vfVisitDate, r.vfVisitMode),
      r.packageDate, r.packageWeek ? `W ${r.packageWeek}` : null,
      r.packageStatus, r.finalStatus ? FINAL_TEXT[r.finalStatus] : null,
      r.pmQi, r.nfmAuditor, r.pkgIssueDetails, r.nfmSnag,
    ]);
  }
  for (const c of [7, 8, 10, 11, 12]) ws.getColumn(c).numFmt = "d/mmm/yy";
  ws.getColumn(16).numFmt = "0.##";
  for (const c of [17, 18, 19]) ws.getColumn(c).alignment = { wrapText: true, vertical: "top" };
  ws.getColumn(1).numFmt = "@"; // keep codes like 3011 / U0743 as text

  // dropdowns so users can't type invalid statuses
  const last = Math.max(rows.length + 500, 1000);
  const lists: [number, string][] = [[4, "P1,P2,P3,P4"], [5, "HC,LC,HUB"], [14, "OK,NOK"], [15, "Accepted,Rejected,Pipeline L1,Pipeline NFM"]];
  for (let r = 2; r <= last; r++)
    for (const [c, list] of lists)
      ws.getCell(r, c).dataValidation = { type: "list", allowBlank: true, formulae: [`"${list}"`] };

  if (template) {
    const help = wb.addWorksheet("Instructions");
    help.columns = [{ width: 110 }];
    [
      "How to use this template.",
      "1) Fill one row per site in the 'PM' sheet. Keep the header row unchanged.",
      "2) Required: Site, NFM Region, Sub Region. Others may be empty.",
      "3) Dates: 12/Oct/26 or Excel date. Planned month: October/26. Remote: Office Audit.",
      "4) Package Week: W 27. Package Status OK/NOK. Final Status: Accepted, Rejected, Pipeline L1, Pipeline NFM.",
      "5) PM-QI %: 0–100 (e.g. 75). NFM Auditor: text. PKG Issue Details and NFM Snag: multi-line (wrapped). Blank NFM review cells in an import do not erase existing DB values.",
      `6) Import in Import Excel for fiscal year ${fy}. Re-upload updates existing sites.`,
    ].forEach((line, i) => {
      const row = help.addRow([line]);
      row.alignment = { wrapText: true, vertical: "top" };
      if (i === 0) row.font = { bold: true, size: 13 };
    });
  }

  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export const xlsxHeaders = (filename: string) => ({
  "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "Content-Disposition": `attachment; filename="${filename}"`,
  "Cache-Control": "no-store",
});
