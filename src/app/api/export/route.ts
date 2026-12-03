import { db } from "@/lib/db";
import { canEdit, getViewerOrNull, workOrderScope } from "@/lib/auth";
import { sitesWhere } from "@/lib/sites-query";
import { buildPmWorkbook, xlsxHeaders } from "@/lib/excel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v) return new Response("Unauthorized", { status: 401 });
  if (!canEdit(v)) return new Response("Forbidden", { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  if (!/^FY\d{2}-\d{2}$/.test(sp.fy ?? "")) return new Response("Bad fiscal year", { status: 400 });

  const rows = await db.workOrder.findMany({
    where: sitesWhere(sp, await workOrderScope(v)),
    orderBy: { siteCode: "asc" },
    include: { site: true },
  });
  const file = await buildPmWorkbook(rows, sp.fy, false);
  return new Response(file, { headers: xlsxHeaders(`pm-${sp.fy}-${new Date().toISOString().slice(0, 10)}.xlsx`) });
}
