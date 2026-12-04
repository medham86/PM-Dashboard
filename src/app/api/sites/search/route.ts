import { db } from "@/lib/db";
import { getViewerOrNull, workOrderScope } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Type-ahead: every site code that STARTS WITH q, limited to what the viewer may see. */
export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v) return new Response("Unauthorized", { status: 401 });
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return Response.json([]);

  try {
    const rows = await db.workOrder.findMany({
      where: { kind: "PM", AND: [await workOrderScope(v)], siteCode: { startsWith: q, mode: "insensitive" } },
      distinct: ["siteCode"],
      orderBy: { siteCode: "asc" },
      take: 8,
      select: { siteCode: true, nfmRegion: true, subRegion: true },
    });
    return Response.json(rows.map((r) => ({ code: r.siteCode, region: r.nfmRegion, sub: r.subRegion })));
  } catch (e) {
    console.error("sites/search failed:", e);
    return Response.json([], { status: 503 });
  }
}
