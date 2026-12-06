"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { parsePmWorkbook } from "@/lib/import/pm-sheet";
import { upserts } from "@/lib/import/upsert";
import type { Key } from "@/lib/i18n/dict";

export type ResetMode = "A" | "B";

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
    deleteCounts: {
      workOrders: number;
      emReadings: number;
      generators: number;
      sites: number;
      nfmRiskCount: number;
    };
    createCounts: { workOrders: number; sites: number };
    missingSitesInDbNotInFile: { count: number; examples: string[] };
    scopeRegionsNoData: string[];
    present: unknown;
  };
};

export type ResetExecuteState = {
  status: "idle" | "done" | "error";
  message?: string;
  deleted?: { workOrders: number; sites: number; generators: number; emReadings: number };
  created?: { workOrders: number; sites: number };
};

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const INVALID_THRESHOLD = 0.2;
const CHUNK = 100;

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

export async function executeReset(_: ResetExecuteState, fd: FormData): Promise<ResetExecuteState> {
  const admin = await requireAdmin();
  const { t } = await getT();

  const mode = (String(fd.get("mode") ?? "A") === "B" ? "B" : "A") as ResetMode;
  const fy = String(fd.get("fy") ?? "").trim().toUpperCase();
  const deleteOrphanSites = fd.get("deleteOrphanSites") === "on";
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

  const totalRows = parsed.rows.length + parsed.errors.length;
  const validRows = parsed.rows.length;
  const invalidRows = parsed.errors.length;
  if (validRows === 0 || invalidRows / Math.max(totalRows, 1) > INVALID_THRESHOLD) {
    return { status: "error", message: t("reset_plan_invalid_block") };
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        // Advisory lock: prevent concurrent reset/import
        const lockRes = await tx.$queryRawUnsafe<{ locked: boolean }[]>(
          "SELECT pg_try_advisory_xact_lock(hashtext('pm_reset_lock')) as locked",
        );
        const locked = lockRes?.[0]?.locked ?? false;
        if (!locked) throw new Error("LOCKED");

        let deleted = { workOrders: 0, sites: 0, generators: 0, emReadings: 0 };
        const fileCodes = new Set(parsed.rows.map((r) => r.code));

        if (mode === "B") {
          // Wipe: EmReading -> WorkOrder -> Generator -> Site
          const delEm = await tx.emReading.deleteMany({});
          const delWo = await tx.workOrder.deleteMany({});
          const delGen = await tx.generator.deleteMany({});
          const delSite = await tx.site.deleteMany({});
          deleted = { emReadings: delEm.count, workOrders: delWo.count, generators: delGen.count, sites: delSite.count };
        } else {
          // Mode A: delete PM work orders for fy, and their EM readings via cascade? EmReading relates to WorkOrder; deleting WOs will remove EmReading rows if onDelete cascade? Schema: EmReading has workOrder relation without onDelete shown; but safer delete EM readings for those WOs first.
          const woIds = await tx.workOrder.findMany({ where: { kind: "PM", fiscalYear: fy }, select: { id: true } });
          const ids = woIds.map((w) => w.id);
          if (ids.length) {
            const delEm = await tx.emReading.deleteMany({ where: { workOrderId: { in: ids } } });
            deleted.emReadings = delEm.count;
          }
          const delWo = await tx.workOrder.deleteMany({ where: { kind: "PM", fiscalYear: fy } });
          deleted.workOrders = delWo.count;

          if (deleteOrphanSites) {
            const allSites = await tx.site.findMany({ select: { code: true } });
            const candidates = allSites.map((s) => s.code).filter((c) => !fileCodes.has(c));
            if (candidates.length) {
              const withAnyWo = await tx.workOrder.findMany({
                where: { siteCode: { in: candidates } },
                select: { siteCode: true },
                distinct: ["siteCode"],
              });
              const hasWo = new Set(withAnyWo.map((w) => w.siteCode));
              const orphans = candidates.filter((c) => !hasWo.has(c));
              if (orphans.length) {
                // delete generators of orphans first
                const delGen = await tx.generator.deleteMany({ where: { siteCode: { in: orphans } } });
                deleted.generators = delGen.count;
                const delSite = await tx.site.deleteMany({ where: { code: { in: orphans } } });
                deleted.sites = delSite.count;
              }
            }
          }
        }

        // Insert new data in chunks
        let createdSites = 0;
        let createdWos = 0;
        const rows = parsed.rows;
        for (let i = 0; i < rows.length; i += CHUNK) {
          const chunk = rows.slice(i, i + CHUNK);
          for (const r of chunk) {
            const ops = upserts(r, fy, parsed.present);
            // ops: [site upsert, wo upsert]
            await ops[0];
            await ops[1];
          }
          createdWos += chunk.length;
        }
        // Count distinct sites created/updated set
        createdSites = fileCodes.size;

        // Audit log summary
        try {
          await tx.auditLog.create({
            data: {
              action: "RESET_DATA",
              userId: admin.id,
              userName: admin.name,
              newValue: JSON.stringify({
                mode,
                fy,
                fileName: file.name,
                deleted,
                created: { workOrders: createdWos, sites: createdSites },
              }),
            },
          });
        } catch (e) {
          console.error("reset audit log failed", e);
        }

        return { deleted, created: { workOrders: createdWos, sites: createdSites } };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    revalidatePath("/dashboard", "layout");
    return {
      status: "done",
      message: t("reset_success", {
        dw: result.deleted.workOrders,
        ds: result.deleted.sites,
        dg: result.deleted.generators,
        de: result.deleted.emReadings,
        cw: result.created.workOrders,
        cs: result.created.sites,
      }),
      deleted: result.deleted,
      created: result.created,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "LOCKED") return { status: "error", message: t("reset_err_running") };
    console.error("executeReset failed", e);
    return { status: "error", message: t("save_failed") };
  }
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

  if (validRows === 0) {
    return { status: "blocked", message: t("reset_plan_invalid_block"), mode, fy, deleteOrphanSites, fileName: file.name };
  }
  if (invalidRows / Math.max(totalRows, 1) > INVALID_THRESHOLD) {
    return { status: "blocked", message: t("reset_plan_invalid_block"), mode, fy, deleteOrphanSites, fileName: file.name };
  }

  const cols = headerColumnsPreview(parsed);

  let deleteCounts = { workOrders: 0, emReadings: 0, generators: 0, sites: 0, nfmRiskCount: 0 };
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
      deleteCounts = { workOrders: woCount, emReadings: emCount, generators: genCount, sites: siteCount, nfmRiskCount };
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
        const fileCodes = new Set(parsed.rows.map((r) => r.code));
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
      deleteCounts = { workOrders: woCount, emReadings: emCount, generators: 0, sites: sitesToDelete, nfmRiskCount };
    }
  } catch (e) {
    console.error(e);
    return { status: "error", message: t("save_failed"), mode, fy, deleteOrphanSites, fileName: file.name };
  }

  const fileCodes = new Set(parsed.rows.map((r) => r.code));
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

  return {
    status: "ready",
    mode,
    fy,
    deleteOrphanSites,
    fileName: file.name,
    fileBase64,
    backupDownloaded: false,
    summary: {
      totalRows,
      validRows,
      invalidRows,
      sampleErrors: parsed.errors.slice(0, 50),
      columnsFound: cols.found,
      columnsMissing: cols.missing,
      deleteCounts,
      createCounts: { workOrders: parsed.rows.length, sites: fileCodes.size },
      missingSitesInDbNotInFile: { count: missingInFile.length, examples: missingInFile.slice(0, 20) },
      scopeRegionsNoData,
      present: parsed.present,
    },
  };
}
