import ExcelJS from "exceljs";
import { canEdit, getViewerOrNull, workOrderScope } from "@/lib/auth";
import { loadDue, utcToday } from "@/lib/due";
import { DUE_FILTERS, filterDue, type DueFilter } from "@/lib/due-calc";
import { xlsxHeaders } from "@/lib/excel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v) return new Response("Unauthorized", { status: 401 });
  if (!canEdit(v)) return new Response("Forbidden", { status: 403 });

  const sp = new URL(req.url).searchParams;
  const state = (DUE_FILTERS.includes(sp.get("state") as DueFilter) ? sp.get("state") : "attention") as DueFilter;
  const rows = filterDue(await loadDue({ AND: [await workOrderScope(v)] }, utcToday()), sp.get("region") ?? "", state);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("PM due", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    ["Site", 12], ["NFM Region", 16], ["Sub Region", 16], ["Priority", 10], ["Class", 10], ["Interval (months)", 16],
    ["Last PM", 14], ["Next due", 14], ["Days to due (negative = overdue)", 30], ["State", 12], ["Sheet plans too late", 20],
  ].map(([header, width]) => ({ header: header as string, width: width as number }));
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E8C" } };
  });
  for (const r of rows) ws.addRow([r.code, r.region, r.sub, r.priority, r.cls, r.months, r.lastDone, r.nextDue, r.state === "none" ? null : r.days, r.state, r.plannedLate ? "Yes" : ""]);
  ws.getColumn(1).numFmt = "@";
  ws.getColumn(7).numFmt = "d/mmm/yy";
  ws.getColumn(8).numFmt = "d/mmm/yy";

  const file = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return new Response(file, { headers: xlsxHeaders(`pm-due-${new Date().toISOString().slice(0, 10)}.xlsx`) });
}
