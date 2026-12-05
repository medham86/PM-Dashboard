import { canImport, getViewerOrNull } from "@/lib/auth";
import { buildPmWorkbook, xlsxHeaders } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v) return new Response("Unauthorized", { status: 401 });
  if (!canImport(v)) return new Response("Forbidden", { status: 403 });

  const fy = new URL(req.url).searchParams.get("fy") ?? "";
  if (!/^FY\d{2}-\d{2}$/.test(fy)) return new Response("Bad fiscal year", { status: 400 });

  const file = await buildPmWorkbook([], fy, true);
  return new Response(file, { headers: xlsxHeaders(`pm-template-${fy}.xlsx`) });
}
