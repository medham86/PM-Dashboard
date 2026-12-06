import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { db } from "@/lib/db";
import { getViewerOrNull } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function modeAWhere(fy: string) {
  return { kind: "PM" as const, fiscalYear: fy };
}

export async function GET(req: Request) {
  const v = await getViewerOrNull();
  if (!v || v.role !== "admin") return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "B" ? "B" : "A";
  const fy = (url.searchParams.get("fy") ?? "").trim().toUpperCase();

  if (!/^FY\d{2}-\d{2}$/.test(fy)) return NextResponse.json({ error: "invalid_fy" }, { status: 400 });

  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13); // YYYYMMDDTHH
  const filename = `pm-backup-${mode === "B" ? "wipe-all" : "replace"}-${fy}-${stamp}.json.gz`;

  try {
    if (mode === "B") {
      const [emReadings, workOrders, generators, sites] = await Promise.all([
        db.emReading.findMany({ orderBy: { workOrderId: "asc" } }),
        db.workOrder.findMany({ orderBy: { id: "asc" } }),
        db.generator.findMany({ orderBy: { id: "asc" } }),
        db.site.findMany({ orderBy: { code: "asc" } }),
      ]);
      const payload = {
        meta: { mode, fy, createdAt: new Date().toISOString(), createdBy: v.id },
        emReadings,
        workOrders,
        generators,
        sites,
      };
      const buf = Buffer.from(JSON.stringify(payload, null, 2), "utf8");
      if (buf.length > 4.5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "backup_too_large", message: "Backup exceeds ~4.5MB; use Neon branch or split backup." },
          { status: 413 },
        );
      }
      const gz = gzipSync(buf);
      return new Response(gz as unknown as BodyInit, {
        headers: {
          "Content-Type": "application/gzip",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // Mode A: only PM work orders for fy + sites referenced by them
    const workOrders = await db.workOrder.findMany({
      where: modeAWhere(fy),
      orderBy: { id: "asc" },
    });
    const siteCodes = [...new Set(workOrders.map((w) => w.siteCode))];
    const sites = await db.site.findMany({ where: { code: { in: siteCodes } }, orderBy: { code: "asc" } });
    const generators = await db.generator.findMany({ where: { siteCode: { in: siteCodes } }, orderBy: { id: "asc" } });
    const woIds = workOrders.map((w) => w.id);
    const emReadings = woIds.length
      ? await db.emReading.findMany({ where: { workOrderId: { in: woIds } }, orderBy: { workOrderId: "asc" } })
      : [];

    const payload = {
      meta: { mode, fy, createdAt: new Date().toISOString(), createdBy: v.id },
      emReadings,
      workOrders,
      generators,
      sites,
    };
    const buf = Buffer.from(JSON.stringify(payload, null, 2), "utf8");
    if (buf.length > 4.5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "backup_too_large", message: "Backup exceeds ~4.5MB; use Neon branch or split backup." },
        { status: 413 },
      );
    }
    const gz = gzipSync(buf);
    return new Response(gz as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("backup error", e);
    return NextResponse.json({ error: "backup_failed" }, { status: 500 });
  }
}
