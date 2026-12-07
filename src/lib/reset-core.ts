import type { Prisma } from "@prisma/client";
import { withDirectPrisma } from "./direct-db";
import type { ParsedPmRow } from "./import/pm-sheet";

export const RESET_CHUNK_SIZE = 1000;
export const RESET_COVERAGE_THRESHOLD = 0.6;

export type ResetMode = "A" | "B";

export type ResetTimings = {
  locks: number;
  coverage: number;
  deletes: number;
  sites: number;
  workOrders: number;
  audit: number;
  total: number;
};

export type ResetCoverage = {
  existingSites: number;
  presentSites: number;
  missingSites: number;
  percent: number;
  requiresConfirm: boolean;
};

export type ResetCoreResult = {
  deleted: { workOrders: number; sites: number; generators: number; emReadings: number };
  created: { workOrders: number; sites: number };
  coverage: ResetCoverage;
  timings: ResetTimings;
  statements: number;
};

export type ResetCoreInput = {
  mode: ResetMode;
  fy: string;
  deleteOrphanSites: boolean;
  coverageConfirm: boolean;
  rows: ParsedPmRow[];
  fileName: string;
  admin: { id: string; name: string | null };
};

type SiteShape = {
  code: string;
  nfmRegion: string;
  subRegion: string;
  priority: string | null;
  siteClass: string | null;
  powerType: string | null;
  hasGenerator: boolean;
};

export class ResetCoreError extends Error {
  constructor(public readonly code: "LOCKED" | "COVERAGE_UNCONFIRMED") {
    super(code);
    this.name = "ResetCoreError";
  }
}

export function chunkArray<T>(items: T[], size = RESET_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

export function dedupeRowsBySite(rows: ParsedPmRow[]): ParsedPmRow[] {
  const byCode = new Map<string, ParsedPmRow>();
  for (const row of rows) byCode.set(row.code, row);
  return [...byCode.values()];
}

export function siteShapeFromRow(row: ParsedPmRow): SiteShape {
  return {
    code: row.code,
    nfmRegion: row.nfmRegion,
    subRegion: row.subRegion,
    priority: row.priority,
    siteClass: row.siteClass,
    powerType: row.powerType,
    hasGenerator: row.hasGenerator,
  };
}

function sameSite(a: SiteShape, b: SiteShape): boolean {
  return (
    a.nfmRegion === b.nfmRegion &&
    a.subRegion === b.subRegion &&
    (a.priority ?? null) === (b.priority ?? null) &&
    (a.siteClass ?? null) === (b.siteClass ?? null) &&
    (a.powerType ?? null) === (b.powerType ?? null) &&
    a.hasGenerator === b.hasGenerator
  );
}

export function planSiteWrites(
  rows: ParsedPmRow[],
  existingSites: SiteShape[],
): { newSites: SiteShape[]; changedSites: SiteShape[]; unchangedSites: number } {
  const existingByCode = new Map(existingSites.map((site) => [site.code, site]));
  const newSites: SiteShape[] = [];
  const changedSites: SiteShape[] = [];
  let unchangedSites = 0;

  for (const row of rows) {
    const desired = siteShapeFromRow(row);
    const current = existingByCode.get(row.code);
    if (!current) {
      newSites.push(desired);
    } else if (!sameSite(current, desired)) {
      changedSites.push(desired);
    } else {
      unchangedSites += 1;
    }
  }

  return { newSites, changedSites, unchangedSites };
}

export function computeCoverage(
  existingFySiteCodes: Iterable<string>,
  fileCodes: Set<string>,
): ResetCoverage {
  const existing = [...new Set(existingFySiteCodes)];
  const presentSites = existing.filter((code) => fileCodes.has(code)).length;
  const existingSites = existing.length;
  const missingSites = existingSites - presentSites;
  const percent = existingSites === 0 ? 100 : (presentSites / existingSites) * 100;
  return {
    existingSites,
    presentSites,
    missingSites,
    percent,
    requiresConfirm: existingSites > 0 && percent / 100 < RESET_COVERAGE_THRESHOLD,
  };
}

function workOrderCreateData(row: ParsedPmRow, fy: string): Prisma.WorkOrderCreateManyInput {
  return {
    key: `PM:${row.code}:${fy}`,
    kind: "PM",
    fiscalYear: fy,
    siteCode: row.code,
    nfmRegion: row.nfmRegion,
    subRegion: row.subRegion,
    prevPmDate: row.prevPmDate,
    currentPmDate: row.currentPmDate,
    plannedMonth: row.plannedMonth,
    l1VisitDate: row.l1VisitDate,
    l1VisitMode: row.l1VisitMode,
    vfVisitDate: row.vfVisitDate,
    vfVisitMode: row.vfVisitMode,
    packageDate: row.packageDate,
    packageWeek: row.packageWeek,
    packageStatus: row.packageStatus,
    finalStatus: row.finalStatus,
    pmQi: row.pmQi,
    nfmAuditor: row.nfmAuditor,
    pkgIssueDetails: row.pkgIssueDetails,
    nfmSnag: row.nfmSnag,
    raw: row.raw as Prisma.InputJsonValue,
  };
}

async function updateSiteBatch(tx: Prisma.TransactionClient, sites: SiteShape[]): Promise<void> {
  if (sites.length === 0) return;
  const codes = sites.map((site) => site.code);
  const nfmRegions = sites.map((site) => site.nfmRegion);
  const subRegions = sites.map((site) => site.subRegion);
  const priorities = sites.map((site) => site.priority);
  const siteClasses = sites.map((site) => site.siteClass);
  const powerTypes = sites.map((site) => site.powerType);
  const hasGenerators = sites.map((site) => site.hasGenerator);

  await tx.$executeRaw`
    UPDATE "Site" AS s
    SET
      "nfmRegion" = v.nfm_region,
      "subRegion" = v.sub_region,
      "priority" = v.priority,
      "siteClass" = v.site_class,
      "powerType" = v.power_type,
      "hasGenerator" = v.has_generator
    FROM (
      SELECT * FROM unnest(
        ${codes}::text[],
        ${nfmRegions}::text[],
        ${subRegions}::text[],
        ${priorities}::text[],
        ${siteClasses}::text[],
        ${powerTypes}::text[],
        ${hasGenerators}::boolean[]
      ) AS t(code, nfm_region, sub_region, priority, site_class, power_type, has_generator)
    ) AS v
    WHERE s.code = v.code
  `;
}

export async function runResetCore(input: ResetCoreInput): Promise<ResetCoreResult> {
  const rows = dedupeRowsBySite(input.rows);
  const fileCodes = new Set(rows.map((row) => row.code));
  const timings: ResetTimings = { locks: 0, coverage: 0, deletes: 0, sites: 0, workOrders: 0, audit: 0, total: 0 };
  let statements = 0;
  const startedAt = Date.now();

  const count = async <T>(operation: Promise<T>): Promise<T> => {
    statements += 1;
    return operation;
  };

  return withDirectPrisma(async (client) => {
    const result = await client.$transaction(
      async (tx) => {
        let phaseStarted = Date.now();
        const lockRes = await count(
          tx.$queryRawUnsafe<{ locked: boolean }[]>(
            "SELECT pg_try_advisory_xact_lock(hashtext('pm_reset_lock')) as locked",
          ),
        );
        if (!lockRes?.[0]?.locked) throw new ResetCoreError("LOCKED");
        timings.locks = Date.now() - phaseStarted;

        phaseStarted = Date.now();
        const existingFySites = await count(
          tx.workOrder.findMany({
            where: { kind: "PM", fiscalYear: input.fy },
            select: { siteCode: true },
            distinct: ["siteCode"],
          }),
        );
        const coverage = computeCoverage(
          existingFySites.map((site) => site.siteCode),
          fileCodes,
        );
        if (coverage.requiresConfirm && !input.coverageConfirm) {
          throw new ResetCoreError("COVERAGE_UNCONFIRMED");
        }
        timings.coverage = Date.now() - phaseStarted;

        const deleted = { workOrders: 0, sites: 0, generators: 0, emReadings: 0 };
        phaseStarted = Date.now();

        if (input.mode === "B") {
          const delEm = await count(tx.emReading.deleteMany({}));
          const delWo = await count(tx.workOrder.deleteMany({}));
          const delGen = await count(tx.generator.deleteMany({}));
          const delSite = await count(tx.site.deleteMany({}));
          deleted.emReadings = delEm.count;
          deleted.workOrders = delWo.count;
          deleted.generators = delGen.count;
          deleted.sites = delSite.count;
        } else {
          const delEm = await count(
            tx.emReading.deleteMany({
              where: { workOrder: { is: { kind: "PM", fiscalYear: input.fy } } },
            }),
          );
          deleted.emReadings = delEm.count;
          const delWo = await count(
            tx.workOrder.deleteMany({ where: { kind: "PM", fiscalYear: input.fy } }),
          );
          deleted.workOrders = delWo.count;
        }

        const allSites = await count(
          tx.site.findMany({
            select: {
              code: true,
              nfmRegion: true,
              subRegion: true,
              priority: true,
              siteClass: true,
              powerType: true,
              hasGenerator: true,
            },
          }),
        );

        if (input.mode === "A" && input.deleteOrphanSites) {
          const candidates = allSites.map((site) => site.code).filter((code) => !fileCodes.has(code));
          if (candidates.length) {
            deleted.generators = await count(tx.$executeRaw`
              DELETE FROM "Generator" AS g
              WHERE g."siteCode" = ANY(${candidates}::text[])
                AND NOT EXISTS (
                  SELECT 1 FROM "WorkOrder" AS w WHERE w."siteCode" = g."siteCode"
                )
            `);
            deleted.sites = await count(tx.$executeRaw`
              DELETE FROM "Site" AS s
              WHERE s."code" = ANY(${candidates}::text[])
                AND NOT EXISTS (
                  SELECT 1 FROM "WorkOrder" AS w WHERE w."siteCode" = s."code"
                )
            `);
          }
        }
        timings.deletes = Date.now() - phaseStarted;

        phaseStarted = Date.now();
        const plan = planSiteWrites(rows, allSites);
        for (const chunk of chunkArray(plan.newSites)) {
          await count(tx.site.createMany({ data: chunk }));
        }
        for (const chunk of chunkArray(plan.changedSites)) {
          await count(updateSiteBatch(tx, chunk));
        }
        timings.sites = Date.now() - phaseStarted;

        phaseStarted = Date.now();
        let createdWorkOrders = 0;
        for (const chunk of chunkArray(rows)) {
          const data = chunk.map((row) => workOrderCreateData(row, input.fy));
          await count(tx.workOrder.createMany({ data }));
          createdWorkOrders += chunk.length;
        }
        timings.workOrders = Date.now() - phaseStarted;

        phaseStarted = Date.now();
        try {
          await count(
            tx.auditLog.create({
              data: {
                action: "RESET_DATA",
                userId: input.admin.id,
                userName: input.admin.name,
                newValue: JSON.stringify({
                  mode: input.mode,
                  fy: input.fy,
                  fileName: input.fileName,
                  deleted,
                  created: {
                    workOrders: createdWorkOrders,
                    sites: plan.newSites.length + plan.changedSites.length,
                  },
                  coverage,
                }),
              },
            }),
          );
        } catch (e) {
          console.error("reset audit log failed", e);
        }
        timings.audit = Date.now() - phaseStarted;
        timings.total = Date.now() - startedAt;

        return {
          deleted,
          created: { workOrders: createdWorkOrders, sites: plan.newSites.length + plan.changedSites.length },
          coverage,
          timings,
          statements,
        };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    console.log("[reset] phase timings (ms)", result.timings, "sql statements", result.statements);
    return result;
  });
}
