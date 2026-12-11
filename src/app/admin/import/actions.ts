"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db, withDbRetry } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { parsePmWorkbook, type RowError, type RowWarning, type ParsedPmRow, type ParsedPresent } from "@/lib/import/pm-sheet";
import { upserts } from "@/lib/import/upsert";

export type ConflictItem = {
  site: string;
  level: "site" | "cycle";
  field: string;
  kept: string;
  excel: string;
};

export interface ImportState {
  status: "idle" | "checked" | "imported" | "error";
  message?: string;
  rows?: number;
  sites?: number;
  withoutStatus?: number;
  errors?: RowError[];
  warnings?: RowWarning[];
  conflictCount?: number;
  conflictRecords?: number;
  conflicts?: ConflictItem[];
  keptManual?: number;
  overwrittenManual?: number;
}

const CHUNK = 100;

function eqStr(a: string | null | undefined, b: string | null | undefined) {
  const na = (a ?? "").trim().toLowerCase();
  const nb = (b ?? "").trim().toLowerCase();
  if (!na && !nb) return true;
  return na === nb;
}
function eqDate(a: Date | null | undefined, b: Date | null | undefined) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.getTime() === b.getTime();
}
function eqNum(a: number | null | undefined, b: number | null | undefined) {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return Number(a) === Number(b);
}
function fmtDate(d: Date | null | undefined) {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}
function fmtMonth(d: Date | null | undefined) {
  if (!d) return "";
  return d.toISOString().slice(0, 7);
}

export async function importPm(_: ImportState, fd: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const { t } = await getT();
  const file = fd.get("file");
  const fy = String(fd.get("fy") ?? "").trim().toUpperCase();
  const dryRun = fd.get("intent") !== "import";
  const overwriteManual = fd.get("overwriteManual") === "on" || fd.get("overwriteManual") === "true";

  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { status: "error", message: t("imp_err_fy") };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: t("imp_err_nofile") };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { status: "error", message: t("imp_err_ext") };

  let parsed;
  try {
    const activeAuditors = await db.nfmAuditor.findMany({ where: { active: true }, select: { name: true, nameKey: true } });
    parsed = await parsePmWorkbook(Buffer.from(await file.arrayBuffer()), fy, activeAuditors);
  } catch {
    return { status: "error", message: t("imp_err_read") };
  }
  const { rows, errors, warnings, present } = parsed;
  if (!rows.length) return { status: "error", message: t("imp_err_norows"), errors, warnings };

  const codes = Array.from(new Set(rows.map((r) => r.code)));
  const keys = rows.map((r) => `PM:${r.code}:${fy}`);

  // load existing
  const [sites, wos] = await Promise.all([
    db.site.findMany({ where: { code: { in: codes } }, select: { code: true, manualFields: true, nfmRegion: true, subRegion: true, priority: true, siteClass: true, powerType: true } }),
    db.workOrder.findMany({ where: { key: { in: keys } }, select: { key: true, manualFields: true, nfmRegion: true, subRegion: true, plannedMonth: true, prevPmDate: true, currentPmDate: true, l1VisitDate: true, l1VisitMode: true, vfVisitDate: true, vfVisitMode: true, packageDate: true, packageWeek: true, packageStatus: true, finalStatus: true, pmQi: true, nfmAuditor: true, pkgIssueDetails: true, nfmSnag: true } }),
  ]);
  const siteMap = new Map(sites.map((s) => [s.code, s]));
  const woMap = new Map(wos.map((w) => [w.key, w]));

  const conflicts: ConflictItem[] = [];
  // compute conflicts
  for (const r of rows) {
    const sk = siteMap.get(r.code);
    const wk = woMap.get(`PM:${r.code}:${fy}`);
    const siteManual = sk?.manualFields ?? [];
    const woManual = wk?.manualFields ?? [];
    // site manual conflicts
    if (sk && siteManual.length > 0) {
      if (siteManual.includes("region")) {
        const kept = sk.nfmRegion ?? "";
        const excel = r.nfmRegion ?? "";
        if (!eqStr(kept, excel)) conflicts.push({ site: r.code, level: "site", field: "region", kept, excel });
      }
      if (siteManual.includes("subRegion")) {
        const kept = sk.subRegion ?? "";
        const excel = r.subRegion ?? "";
        if (!eqStr(kept, excel)) conflicts.push({ site: r.code, level: "site", field: "subRegion", kept, excel });
      }
      if (siteManual.includes("priority")) {
        const kept = sk.priority ?? "";
        const excel = r.priority ?? "";
        if (!eqStr(kept, excel)) conflicts.push({ site: r.code, level: "site", field: "priority", kept, excel });
      }
      if (siteManual.includes("siteClass")) {
        const kept = sk.siteClass ?? "";
        const excel = r.siteClass ?? "";
        if (!eqStr(kept, excel)) conflicts.push({ site: r.code, level: "site", field: "siteClass", kept, excel });
      }
      if (siteManual.includes("powerType")) {
        const kept = sk.powerType ?? "";
        const excel = r.powerType ?? "";
        if (!eqStr(kept, excel)) conflicts.push({ site: r.code, level: "site", field: "powerType", kept, excel });
      }
    }
    // WO conflicts
    if (wk && woManual.length > 0 && present) {
      if (woManual.includes("plannedMonth") && present.l1Planned) {
        const kept = fmtMonth(wk.plannedMonth ?? null);
        const excel = fmtMonth(r.plannedMonth ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "plannedMonth", kept, excel });
      }
      if (woManual.includes("prevPmDate") && present.prevPmDate) {
        const kept = fmtDate(wk.prevPmDate ?? null);
        const excel = fmtDate(r.prevPmDate ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "prevPmDate", kept, excel });
      }
      if (woManual.includes("currentPmDate") && present.currentPmDate) {
        const kept = fmtDate(wk.currentPmDate ?? null);
        const excel = fmtDate(r.currentPmDate ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "currentPmDate", kept, excel });
      }
      if (woManual.includes("l1VisitDate") && present.l1Visited) {
        const kept = fmtDate(wk.l1VisitDate ?? null);
        const excel = fmtDate(r.l1VisitDate ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "l1VisitDate", kept, excel });
      }
      if (woManual.includes("l1VisitMode") && present.l1Visited) {
        const kept = wk.l1VisitMode ?? "";
        const excel = r.l1VisitMode ?? "";
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "l1VisitMode", kept, excel });
      }
      if (woManual.includes("vfVisitDate") && present.vfVisited) {
        const kept = fmtDate(wk.vfVisitDate ?? null);
        const excel = fmtDate(r.vfVisitDate ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "vfVisitDate", kept, excel });
      }
      if (woManual.includes("vfVisitMode") && present.vfVisited) {
        const kept = wk.vfVisitMode ?? "";
        const excel = r.vfVisitMode ?? "";
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "vfVisitMode", kept, excel });
      }
      if (woManual.includes("packageDate") && present.packageDate) {
        const kept = fmtDate(wk.packageDate ?? null);
        const excel = fmtDate(r.packageDate ?? null);
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "packageDate", kept, excel });
      }
      if (woManual.includes("packageWeek") && present.packageWeek) {
        const kept = wk.packageWeek != null ? String(wk.packageWeek) : "";
        const excel = r.packageWeek != null ? String(r.packageWeek) : "";
        if (kept !== excel) conflicts.push({ site: r.code, level: "cycle", field: "packageWeek", kept, excel });
      }
    }
  }

  const conflictCount = conflicts.length;
  const conflictRecords = new Set(conflicts.map((c) => c.site)).size;
  const keptManual = overwriteManual ? 0 : conflictCount;
  const overwrittenManual = overwriteManual ? conflictCount : 0;

  const summary = {
    rows: rows.length,
    sites: new Set(rows.map((r) => r.code)).size,
    withoutStatus: rows.filter((r) => !r.finalStatus).length,
    errors,
    warnings,
    conflictCount,
    conflictRecords,
    conflicts: conflicts.slice(0, 50),
    keptManual,
    overwrittenManual,
  };

  if (dryRun) {
    return { status: "checked", message: t("imp_ok_check"), ...summary };
  }

  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const chunkKeys = chunk.map((r) => `PM:${r.code}:${fy}`);
    const before = new Map(
      (await db.workOrder.findMany({ where: { key: { in: chunkKeys } }, select: { key: true, finalStatus: true, packageStatus: true } })).map((w) => [w.key, w]),
    );
    // fetch manual fields for this chunk
    const chunkCodes = Array.from(new Set(chunk.map((r) => r.code)));
    const [chunkSites, chunkWos] = await Promise.all([
      db.site.findMany({ where: { code: { in: chunkCodes } }, select: { code: true, manualFields: true } }),
      db.workOrder.findMany({ where: { key: { in: chunkKeys } }, select: { key: true, manualFields: true } }),
    ]);
    const chunkSiteMap = new Map(chunkSites.map((s) => [s.code, s.manualFields ?? []]));
    const chunkWoMap = new Map(chunkWos.map((w) => [w.key, w.manualFields ?? []]));

    await withDbRetry(() =>
      db.$transaction(
        chunk.flatMap((r) =>
          upserts(r, fy, present, {
            overwriteManual,
            siteManual: chunkSiteMap.get(r.code) ?? [],
            woManual: chunkWoMap.get(`PM:${r.code}:${fy}`) ?? [],
          }),
        ),
      ),
    );

    try {
      const ids = new Map((await db.workOrder.findMany({ where: { key: { in: chunkKeys } }, select: { id: true, key: true } })).map((w) => [w.key, w.id]));
      const logs: Prisma.AuditLogCreateManyInput[] = [];
      for (const r of chunk) {
        const key = `PM:${r.code}:${fy}`;
        const old = before.get(key);
        // standard import change logs
        for (const f of ["finalStatus", "packageStatus"] as const) {
          const o = old?.[f] ?? null;
          const n = r[f];
          if (o !== n && (old || n !== null)) logs.push({ action: "IMPORT_CHANGE", siteCode: r.code, workOrderId: ids.get(key) ?? null, field: f, oldValue: o, newValue: n, userId: admin.id, userName: admin.name });
        }
        if (overwriteManual) {
          // log overrides for conflicting fields we overwrote
          const siteManual = chunkSiteMap.get(r.code) ?? [];
          const woManual = chunkWoMap.get(key) ?? [];
          // simplified: log any manual that existed and is now cleared in effect (best effort)
          for (const mf of siteManual) {
            logs.push({ action: "IMPORT_OVERRIDE", siteCode: r.code, workOrderId: ids.get(key) ?? null, field: `site:${mf}`, oldValue: "manual", newValue: "overwritten-by-import", userId: admin.id, userName: admin.name });
          }
          for (const mf of woManual) {
            logs.push({ action: "IMPORT_OVERRIDE", siteCode: r.code, workOrderId: ids.get(key) ?? null, field: `cycle:${mf}`, oldValue: "manual", newValue: "overwritten-by-import", userId: admin.id, userName: admin.name });
          }
        }
      }
      if (logs.length) await db.auditLog.createMany({ data: logs });
    } catch (e) {
      console.error("import audit log failed (data was imported):", e);
    }
  }
  await db.importLog.create({ data: { fiscalYear: fy, fileName: file.name, rowsOk: rows.length, rowsError: errors.length, createdBy: admin.id } });
  revalidatePath("/dashboard", "layout");
  return { status: "imported", message: t("imp_done", { n: rows.length }), ...summary };
}
