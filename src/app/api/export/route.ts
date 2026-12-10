import { db } from "@/lib/db";
import { getViewerOrNull, workOrderScope } from "@/lib/auth";
import { buildOrderBy, getSortKey, parseSortDir, sitesWhere } from "@/lib/sites-query";
import { buildPmWorkbook, xlsxHeaders } from "@/lib/excel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function csvCell(v: unknown): string {
  if (v == null) return "";
  const s = String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtD(d: Date | null | undefined) {
  if (!d) return "";
  const iso = d.toISOString().slice(0, 10);
  const [y, m, day] = iso.split("-");
  return `${day}/${m}/${y}`;
}

export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v) return new Response("Unauthorized", { status: 401 });

  const sp = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  if (!/^FY\d{2}-\d{2}$/.test(sp.fy ?? "")) return new Response("Bad fiscal year", { status: 400 });

  const sortKey = getSortKey(sp.sort);
  const sortDir = parseSortDir(sp.dir);
  const rows = await db.workOrder.findMany({
    where: sitesWhere(sp, await workOrderScope(v)),
    orderBy: sortKey && sortKey !== "code" ? buildOrderBy(sortKey, sortDir) : buildOrderBy("code", sortDir),
    include: { site: true },
  });

  if (sp.format === "csv") {
    const headers = [
      "Site Code", "NFM Region", "Sub Region", "Priority", "Power Type", "Site Class", "Planned Month",
      "Visit Type", "L1 Visit Date",
      "Package Status", "Package Date",
      "NFM Auditor", "Final Status", "NFM Snag", "PKG Issue Details",
      "PM-QI %", "Site Lat", "Site Lng",
    ];
    const lines = [headers.map(csvCell).join(",")];
    for (const r of rows) {
      lines.push([
        r.siteCode, r.nfmRegion, r.subRegion, r.site.priority ?? "", r.site.powerType ?? "", r.site.siteClass ?? "",
        r.plannedMonth ? r.plannedMonth.toISOString().slice(0, 7) : "", r.l1VisitMode ?? "", fmtD(r.l1VisitDate),
        r.packageStatus ?? "", fmtD(r.packageDate),
        r.nfmAuditor ?? "", r.finalStatus ?? "", r.nfmSnag ?? "", r.pkgIssueDetails ?? "",
        r.pmQi != null ? String(r.pmQi) : "", r.site.lat != null ? String(r.site.lat) : "", r.site.lng != null ? String(r.site.lng) : "",
      ].map(csvCell).join(","));
    }
    const bom = "\uFEFF";
    const body = bom + lines.join("\r\n");
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pm-${sp.fy}-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const file = await buildPmWorkbook(rows, sp.fy!, false);
  return new Response(file, { headers: xlsxHeaders(`pm-${sp.fy}-${new Date().toISOString().slice(0, 10)}.xlsx`) });
}
