"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { parsePmWorkbook } from "@/lib/import/pm-sheet";
import {
  computeCoverage,
  ResetCoreError,
  runResetCore,
  type ResetCoverage,
  type ResetMode,
  type ResetTimings,
} from "@/lib/reset-core";
import type { Key } from "@/lib/i18n/dict";

export type { ResetMode } from "@/lib/reset-core";

export type ResetAnalyzeState = {
  status: "idle" | "ready" | "blocked" | "error";
  message?: string;
  mode?: ResetMode;
  fy?: string;
  deleteOrphanSites?: boolean;
  fileName?: string;
  fileBase64?: string;
  backupDownloaded?: boolean;
  summary?: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    sampleErrors: { row: number; key: Key; code?: string }[];
    columnsFound: string[];
    columnsMissing: string[];
    manualEditsLost?: number;
    deleteCounts: {
      workOrders: number;
      emReadings: number;
      generators: number;
      sites: number;
      nfmRiskCount: number;
    };
    createCounts: { workOrders: number; sites: number };
    missingSitesInDbNotInFile: { count: number; examples: string[] };
    coverage: ResetCoverage;
    scopeRegionsNoData: string[];
    present: unknown;
  };
};

export type ResetExecuteState = {
  status: "idle" | "done" | "error";
  message?: string;
  deleted?: { workOrders: number; sites: number; generators: number; emReadings: number };
  created?: { workOrders: number; sites: number };
  coverage?: ResetCoverage;
  timings?: ResetTimings;
  statements?: number;
};

export type ResetStatusState = {
  status: "idle" | "ok" | "error";
  message?: string;
  fy?: string;
  workOrders?: number;
  sites?: number;
  sitesTotal?: number;
  lastReset?: { createdAt: string; summary: string | null } | null;
  lockHeld?: boolean;
};

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const INVALID_THRESHOLD = 0.2;

function headerColumnsPreview(parsed: Awaited<ReturnType<typeof parsePmWorkbook>>): { found: string[]; missing: string[] } {
  const present = parsed.present;
  const found: string[] = ["Site", "NFM Region", "Sub Region"];
  const missing: string[] = [];
  if (!present) return { found, missing: ["All PM columns (header not found)"] };
  if (present.prevPmDate) found.push("Last PM Date (prev FY)"); else missing.push("Last PM Date (prev FY)");
  if (present.currentPmDate) found.push("Last PM Date (fy)"); else missing.push("Last PM Date (fy)");
  if (present.l1Planned) found.push("L1 Planned Date"); else missing.push("L1 Planned Date");
  if (present.l1Visited) found.push("L1 Visited Date"); else missing.push("L1 Visited Date");
  if (present.vfVisited) found.push("VF Visited Date"); else missing.push("VF Visited Date");
  if (present.packageDate) found.push("Package Date"); else missing.push("Package Date");
  if (present.packageWeek) found.push("Package Week"); else missing.push("Package Week");
  if (present.packageStatus) found.push("Package Status"); else missing.push("Package Status");
  if (present.finalStatus) found.push("Final Status"); else missing.push("Final Status");
  if (present.pmQi) found.push("PM-QI %"); else missing.push("PM-QI %");
  if (present.nfmAuditor) found.push("NFM Auditor"); else missing.push("NFM Auditor");
  if (present.pkgIssueDetails) found.push("PKG Issue Details"); else missing.push("PKG Issue Details");
  if (present.nfmSnag) found.push("NFM Snag"); else missing.push("NFM Snag");
  found.push("Priority", "HUB/HC/LC", "Power");
  return { found, missing };
}

export async function analyzeReset(_: ResetAnalyzeState, fd: FormData): Promise<ResetAnalyzeState> {
  await requireAdmin();
  const { t } = await getT();
  const mode = (String(fd.get("mode") ?? "A") === "B" ? "B" : "A") as ResetMode;
  const fy = String(fd.get("fy") ?? "").trim().toUpperCase();
  const deleteOrphanSites = fd.get("deleteOrphanSites") === "on";
  const file = fd.get("file");

  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { status: "error", message: t("reset_err_fy") };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: t("reset_err_file") };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { status: "error", message: t("reset_err_file") };
  if (file.size > MAX_FILE_BYTES) return { status: "error", message: t("reset_err_file") };

  let parsed;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    parsed = await parsePmWorkbook(buf, fy);
  } catch (e) {
    console.error(e);
    return { status: "error", message: t("imp_err_read") };
  }

  const totalRows = parsed.rows.length + parsed.errors.length;
  const validRows = parsed.rows.length;
  const invalidRows = parsed.errors.length;
  if (validRows === 0) return { status: "blocked", message: t("reset_plan_invalid_block"), mode, fy, deleteOrphanSites, fileName: file.name };
  if (invalidRows / Math.max(totalRows, 1) > INVALID_THRESHOLD) return { status: "blocked", message: t("reset_plan_invalid_block"), mode, fy, deleteOrphanSites, fileName: file.name };

  const cols = headerColumnsPreview(parsed);
  const fileCodes = new Set(parsed.rows.map((r) => r.code));
  let coverage = computeCoverage([], fileCodes);

  try {
    if (mode === "B") {
      const [woCount, emCount, genCount, siteCount] = await Promise.all([
        db.workOrder.count(),
        db.emReading.count(),
        db.generator.count(),
        db.site.count(),
      ]);
      const nfmRiskCount = await db.workOrder.count({
        where: {
          OR: [
            { pmQi: { not: null } },
            { nfmAuditor: { not: null } },
            { pkgIssueDetails: { not: null } },
            { nfmSnag: { not: null } },
            { technicianId: { not: null } },
          ],
        },
      });
      // keep counts in closure for later; compute below
      var modeBCounters = { woCount, emCount, genCount, siteCount, nfmRiskCount };
    } else {
      const woWhere = { kind: "PM" as const, fiscalYear: fy };
      const woCount = await db.workOrder.count({ where: woWhere });
      const emCount = await db.emReading.count({ where: { workOrder: woWhere } });
      const nfmRiskCount = await db.workOrder.count({
        where: {
          ...woWhere,
          OR: [
            { pmQi: { not: null } },
            { nfmAuditor: { not: null } },
            { pkgIssueDetails: { not: null } },
            { nfmSnag: { not: null } },
            { technicianId: { not: null } },
          ],
        },
      });
      let sitesToDelete = 0;
      if (deleteOrphanSites) {
        const allSites = await db.site.findMany({ select: { code: true } });
        const siteCodesInDb = allSites.map((s) => s.code).filter((c) => !fileCodes.has(c));
        if (siteCodesInDb.length) {
          const withAnyWo = await db.workOrder.findMany({
            where: { siteCode: { in: siteCodesInDb } },
            select: { siteCode: true },
            distinct: ["siteCode"],
          });
          const hasWo = new Set(withAnyWo.map((w) => w.siteCode));
          sitesToDelete = siteCodesInDb.filter((c) => !hasWo.has(c)).length;
        }
      }
      var modeACounters = { woCount, emCount, sitesToDelete, nfmRiskCount };
    }
  } catch (e) {
    console.error(e);
    return { status: "error", message: t("save_failed"), mode, fy, deleteOrphanSites, fileName: file.name };
  }

  const existingFySites = await db.workOrder.findMany({ where: { kind: "PM", fiscalYear: fy }, select: { siteCode: true }, distinct: ["siteCode"] });
  let manualEditsLost = 0;
  try {
    const [manualWoCount, manualSiteCount] = await Promise.all([
      db.workOrder.count({ where: { kind: "PM", fiscalYear: fy, NOT: { manualFields: { isEmpty: true } } } }),
      db.site.count({ where: { NOT: { manualFields: { isEmpty: true } } } }),
    ]);
    manualEditsLost = manualWoCount + manualSiteCount;
  } catch (e) {
    manualEditsLost = 0;
  }
  coverage = computeCoverage(existingFySites.map((s) => s.siteCode), fileCodes);

  const allDbSites = await db.site.findMany({ select: { code: true } });
  const missingInFile = allDbSites.map((s) => s.code).filter((c) => !fileCodes.has(c));
  let scopeRegionsNoData: string[] = [];
  try {
    const scopes = await db.userScope.findMany({ select: { nfmRegion: true }, distinct: ["nfmRegion"] });
    if (mode === "B") {
      scopeRegionsNoData = [...new Set(scopes.map((s) => s.nfmRegion))];
    } else {
      const scopedRegions = [...new Set(scopes.map((s) => s.nfmRegion))];
      const regionsInFile = new Set(parsed.rows.map((r) => r.nfmRegion));
      scopeRegionsNoData = scopedRegions.filter((r) => !regionsInFile.has(r));
    }
  } catch (e) {
    console.error(e);
  }

  const fileBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const deleteCounts = mode === "B"
    ? { workOrders: modeBCounters!.woCount, emReadings: modeBCounters!.emCount, generators: modeBCounters!.genCount, sites: modeBCounters!.siteCount, nfmRiskCount: modeBCounters!.nfmRiskCount }
    : { workOrders: modeACounters!.woCount, emReadings: modeACounters!.emCount, generators: 0, sites: modeACounters!.sitesToDelete, nfmRiskCount: modeACounters!.nfmRiskCount };

  return {
    status: "ready",
    mode,
    fy,
    deleteOrphanSites,
    fileName: file.name,
    fileBase64,
    summary: {
      totalRows,
      validRows,
      invalidRows,
      sampleErrors: parsed.errors.slice(0, 10),
      columnsFound: cols.found,
      columnsMissing: cols.missing,
      manualEditsLost,
      deleteCounts,
      createCounts: { workOrders: validRows, sites: new Set(parsed.rows.map((r) => r.code)).size },
      missingSitesInDbNotInFile: { count: missingInFile.length, examples: missingInFile.slice(0, 20) },
      coverage,
      scopeRegionsNoData,
      present: parsed.present,
    },
  };
}

export async function executeReset(_: ResetExecuteState, fd: FormData): Promise<ResetExecuteState> {
  const admin = await requireAdmin();
  const { t } = await getT();
  const mode = (String(fd.get("mode") ?? "A") === "B" ? "B" : "A") as ResetMode;
  const fy = String(fd.get("fy") ?? "").trim().toUpperCase();
  const deleteOrphanSites = fd.get("deleteOrphanSites") === "on";
  const coverageConfirm = fd.get("coverageConfirm") === "on";
  const confirmPhrase = String(fd.get("confirmPhrase") ?? "").trim();
  const backupDownloaded = fd.get("backupDownloaded") === "true";
  const file = fd.get("file");

  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { status: "error", message: t("reset_err_fy") };
  if (mode !== "A" && mode !== "B") return { status: "error", message: t("reset_err_mode") };
  if (!backupDownloaded) return { status: "error", message: t("reset_err_no_backup") };
  const expectedPhrase = mode === "A" ? `REPLACE ${fy}` : "DELETE ALL";
  if (confirmPhrase !== expectedPhrase) return { status: "error", message: t("reset_err_phrase") };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: t("reset_err_file") };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { status: "error", message: t("reset_err_file") };
  if (file.size > MAX_FILE_BYTES) return { status: "error", message: t("reset_err_file") };

  let parsed;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    parsed = await parsePmWorkbook(buf, fy);
  } catch (e) {
    console.error(e);
    return { status: "error", message: t("imp_err_read") };
  }
  if (parsed.rows.length === 0) return { status: "error", message: t("reset_plan_invalid_block") };

  try {
    const result = await runResetCore({
      mode,
      fy,
      deleteOrphanSites,
      coverageConfirm,
      rows: parsed.rows,
      fileName: file.name,
      admin: { id: admin.id, name: admin.name },
    });
    try {
      await db.auditLog.create({
        data: {
          action: "RESET_DATA",
          siteCode: "-",
          userId: admin.id,
          userName: admin.name,
          oldValue: null,
          newValue: JSON.stringify({
            mode,
            fy,
            deleted: result.deleted,
            created: result.created,
            coverage: result.coverage,
            timings: result.timings,
            statements: result.statements,
          }),
        },
      });
    } catch (e) {
      console.error("Reset audit log failed", e);
    }
    revalidatePath("/dashboard", "layout");
    revalidatePath("/admin/users");
    return {
      status: "done",
      message: t("reset_done"),
      deleted: result.deleted,
      created: result.created,
      coverage: result.coverage,
      timings: result.timings,
      statements: result.statements,
    };
  } catch (e) {
    if (e instanceof ResetCoreError && e.code === "LOCKED") return { status: "error", message: t("reset_err_locked") };
    if (e instanceof ResetCoreError && e.code === "COVERAGE_UNCONFIRMED") return { status: "error", message: t("reset_err_coverage") };
    console.error(e);
    return { status: "error", message: t("save_failed") };
  }
}

export async function checkResetStatus(fyInput: string): Promise<ResetStatusState> {
  await requireAdmin();
  const fy = fyInput.trim().toUpperCase();
  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { status: "error", message: "invalid_fy", fy };
  try {
    const fyWhere = { kind: "PM" as const, fiscalYear: fy };
    const [workOrders, fySites, sitesTotal, lastReset, lockRes] = await Promise.all([
      db.workOrder.count({ where: fyWhere }),
      db.workOrder.findMany({ where: fyWhere, select: { siteCode: true }, distinct: ["siteCode"] }),
      db.site.count(),
      db.auditLog.findFirst({
        where: { action: "RESET_DATA" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, newValue: true },
      }),
      db.$queryRawUnsafe<{ locked: boolean }[]>("SELECT pg_try_advisory_xact_lock(hashtext('pm_reset_lock')) as locked"),
    ]);
    let summary: string | null = lastReset?.newValue ?? null;
    if (summary) {
      try {
        const parsed = JSON.parse(summary) as { mode?: string; fy?: string; deleted?: unknown; created?: unknown; coverage?: unknown };
        summary = JSON.stringify({ mode: parsed.mode, fy: parsed.fy, deleted: parsed.deleted, created: parsed.created, coverage: parsed.coverage });
      } catch {
        // keep raw
      }
    }
    return {
      status: "ok",
      fy,
      workOrders,
      sites: fySites.length,
      sitesTotal,
      lastReset: lastReset ? { createdAt: lastReset.createdAt.toISOString(), summary } : null,
      lockHeld: !(lockRes?.[0]?.locked ?? false),
    };
  } catch (e) {
    console.error("checkResetStatus failed", e);
    return { status: "error", message: "status_failed", fy };
  }
}
