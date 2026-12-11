/**
 * Restore a backup created by GET /api/backup (JSON, optionally gzipped).
 * Usage:
 *   npx tsx scripts/restore-backup.ts <backup.json.gz>           # dry run
 *   npx tsx scripts/restore-backup.ts <backup.json.gz> --apply   # write (fails if target has data unless --replace)
 *   npx tsx scripts/restore-backup.ts <backup.json.gz> --apply --replace  # clear scope then restore
 *
 * Safety: never touches UserScope or AuditLog. Runs in a transaction.
 * Requires DIRECT_URL in env (.env). Test on a copy first.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createDirectPrisma } from "../src/lib/direct-db";

type Backup = {
  meta: { mode: "A" | "B"; fy: string; createdAt: string; createdBy: string };
  emReadings: any[];
  workOrders: any[];
  generators: any[];
  sites: any[];
};

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const apply = args.includes("--apply");
  const replace = args.includes("--replace");

  if (!file) {
    console.error("Usage: npx tsx scripts/restore-backup.ts <file.json.gz> [--apply] [--replace]");
    process.exit(1);
  }

  const raw = readFileSync(file);
  let text: string;
  try {
    text = gunzipSync(raw).toString("utf8");
  } catch {
    text = raw.toString("utf8");
  }
  const data = JSON.parse(text) as Backup;

  console.log("Backup meta:", data.meta);
  console.log(
    `Counts in backup: sites=${data.sites.length}, generators=${data.generators.length}, workOrders=${data.workOrders.length}, emReadings=${data.emReadings.length}`,
  );
  console.log(`Mode: ${apply ? (replace ? "APPLY + REPLACE" : "APPLY") : "DRY-RUN"}`);

  const prisma = createDirectPrisma();
  try {
    if (!apply) {
      console.log("Dry run only. Re-run with --apply to write.");
      return;
    }

    await prisma.$transaction(
    async (tx) => {
      // Scope checks
      if (!replace) {
        const existingWo = await tx.workOrder.count();
        if (existingWo > 0) {
          throw new Error(
            `Target has ${existingWo} work orders. Refusing to restore without --replace (or use an empty DB/copy).`,
          );
        }
      } else {
        // Replace scope: clear all data tables in FK order
        await tx.emReading.deleteMany({});
        await tx.workOrder.deleteMany({});
        await tx.generator.deleteMany({});
        await tx.site.deleteMany({});
      }

      // Insert in order: sites, generators, workOrders, emReadings
      for (const s of data.sites) {
        await tx.site.create({
          data: {
            code: s.code,
            nfmRegion: s.nfmRegion,
            subRegion: s.subRegion,
            priority: s.priority ?? null,
            siteClass: s.siteClass ?? null,
            powerType: s.powerType ?? null,
            hasGenerator: !!s.hasGenerator,
            lat: s.lat ?? null,
            lng: s.lng ?? null,
            manualFields: Array.isArray(s.manualFields) ? s.manualFields : [],
            updatedAt: s.updatedAt ? new Date(s.updatedAt) : new Date(),
          },
        });
      }

      for (const g of data.generators) {
        await tx.generator.create({
          data: {
            id: g.id,
            siteCode: g.siteCode,
            serial: g.serial ?? null,
            brand: g.brand ?? null,
            model: g.model ?? null,
            kva: g.kva ?? null,
            active: g.active ?? true,
          },
        });
      }

      // Reset generator sequence if needed (Postgres)
      if (data.generators.length > 0) {
        const maxId = Math.max(...data.generators.map((g: any) => Number(g.id)));
        await tx.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"Generator"', 'id'), ${maxId}, true)`,
        );
      }

      for (const w of data.workOrders) {
        await tx.workOrder.create({
          data: {
            id: w.id,
            key: w.key,
            kind: w.kind,
            fiscalYear: w.fiscalYear,
            siteCode: w.siteCode,
            generatorId: w.generatorId ?? null,
            nfmRegion: w.nfmRegion,
            subRegion: w.subRegion,
            prevPmDate: w.prevPmDate ? new Date(w.prevPmDate) : null,
            currentPmDate: w.currentPmDate ? new Date(w.currentPmDate) : null,
            plannedMonth: w.plannedMonth ? new Date(w.plannedMonth) : null,
            l1VisitDate: w.l1VisitDate ? new Date(w.l1VisitDate) : null,
            l1VisitMode: w.l1VisitMode ?? null,
            vfVisitDate: w.vfVisitDate ? new Date(w.vfVisitDate) : null,
            vfVisitMode: w.vfVisitMode ?? null,
            packageDate: w.packageDate ? new Date(w.packageDate) : null,
            packageWeek: w.packageWeek ?? null,
            packageStatus: w.packageStatus ?? null,
            finalStatus: w.finalStatus ?? null,
            pmQi: w.pmQi ?? null,
            nfmAuditor: w.nfmAuditor ?? null,
            pkgIssueDetails: w.pkgIssueDetails ?? null,
            nfmSnag: w.nfmSnag ?? null,
            technicianId: w.technicianId ?? null,
            raw: w.raw ?? undefined,
            manualFields: Array.isArray(w.manualFields) ? w.manualFields : [],
            updatedAt: w.updatedAt ? new Date(w.updatedAt) : new Date(),
          },
        });
      }

      if (data.workOrders.length > 0) {
        const maxId = Math.max(...data.workOrders.map((w: any) => Number(w.id)));
        await tx.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"WorkOrder"', 'id'), ${maxId}, true)`,
        );
      }

      for (const e of data.emReadings) {
        await tx.emReading.create({
          data: {
            workOrderId: e.workOrderId,
            runningHours: e.runningHours != null ? e.runningHours : null,
            fuelLevelPct: e.fuelLevelPct ?? null,
            oilLevel: e.oilLevel ?? null,
            batteryVoltage: e.batteryVoltage != null ? e.batteryVoltage : null,
            coolantOk: e.coolantOk ?? null,
            faultsFound: e.faultsFound ?? null,
            checklist: e.checklist ?? undefined,
            photos: e.photos ?? undefined,
          },
        });
      }
    },
    { timeout: 120_000 },
  );

    console.log("Restore complete.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Restore failed:", e);
  process.exit(1);
});
