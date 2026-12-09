import { db } from "@/lib/db";
import { getViewerOrNull, workOrderScope } from "@/lib/auth";
import { buildOrderBy, getSortKey, parseSortDir, sitesWhere } from "@/lib/sites-query";
import { buildPmWorkbook, xlsxHeaders } from "@/lib/excel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
  const file = await buildPmWorkbook(rows, sp.fy!, false);
  return new Response(file, { headers: xlsxHeaders(`pm-${sp.fy}-${new Date().toISOString().slice(0, 10)}.xlsx`) });
}
