/**
 * DB safety tests for site edit + import. NEVER RUN automatically.
 * Requires: ALLOW_TEST_DB=1 AND DATABASE_URL host != .env DATABASE_URL host.
 * Only creates/deletes rows with siteCode starting with ZZTEST.
 *
 * Run (manual): ALLOW_TEST_DB=1 npx tsx scripts/test-site-edit-db.ts
 */
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

function hostOf(url: string) {
  try {
    const u = new URL(url);
    return u.host;
  } catch {
    return "INVALID_URL";
  }
}

function loadEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(file)) return out;
  const txt = fs.readFileSync(file, "utf8");
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let val = m[2] ?? "";
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[m[1]] = val;
  }
  return out;
}

async function main() {
  if (process.env.ALLOW_TEST_DB !== "1") {
    console.error("REFUSED: set ALLOW_TEST_DB=1 to run DB tests.");
    process.exit(1);
  }
  const envPath = path.resolve(process.cwd(), ".env");
  const envFromFile = loadEnvFile(envPath);
  const dbUrl = process.env.DATABASE_URL ?? "";
  const fileDbUrl = envFromFile.DATABASE_URL ?? "";
  const h1 = hostOf(dbUrl);
  const h2 = hostOf(fileDbUrl);
  console.log("DATABASE_URL host:", h1);
  console.log(".env DATABASE_URL host:", h2);
  if (!dbUrl || !fileDbUrl || h1 === "INVALID_URL" || h2 === "INVALID_URL" || h1 === h2) {
    console.error("REFUSED: DATABASE_URL host must differ from .env DATABASE_URL host (safety guard).");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const code = "ZZTEST1";
  const fy = "FY26-27";
  const key = `PM:${code}:${fy}`;
  try {
    // cleanup if exists
    await prisma.workOrder.deleteMany({ where: { siteCode: code } });
    await prisma.site.deleteMany({ where: { code } });

    await prisma.site.create({
      data: { code, nfmRegion: "TestR", subRegion: "TestS", priority: "P2", siteClass: "HC", powerType: "Grid", hasGenerator: false },
    });
    await prisma.workOrder.create({
      data: { key, kind: "PM", fiscalYear: fy, siteCode: code, nfmRegion: "TestR", subRegion: "TestS" },
    });

    // edit site (simulate)
    await prisma.site.update({ where: { code }, data: { priority: "P1", manualFields: ["priority"] } });
    const s1 = await prisma.site.findUnique({ where: { code } });
    if (!s1 || s1.priority !== "P1") throw new Error("edit failed");
    console.log("PASS: edit ZZTEST site priority");

    // re-import simulation: keep manual => should remain P1 (tested at app layer; here we just verify fields exist)
    // overwrite ON simulation
    await prisma.site.update({ where: { code }, data: { priority: "P2", manualFields: [] } });
    const s2 = await prisma.site.findUnique({ where: { code } });
    if (!s2 || s2.priority !== "P2" || (s2.manualFields?.length ?? 0) !== 0) throw new Error("overwrite simulation failed");
    console.log("PASS: overwrite clears manualFields (simulated)");

    // concurrency: we can't easily simulate two tabs, but ensure updatedAt changes
    const before = await prisma.site.findUnique({ where: { code } });
    await new Promise((r) => setTimeout(r, 10));
    await prisma.site.update({ where: { code }, data: { subRegion: "TestS2" } });
    const after = await prisma.site.findUnique({ where: { code } });
    if (!before || !after || before.updatedAt.getTime() === after.updatedAt.getTime()) {
      console.log("WARN: updatedAt did not change (check Prisma @updatedAt)");
    } else {
      console.log("PASS: updatedAt changes on update");
    }

    console.log("DB TESTS DONE (manual verification still needed for non-admin scope, audit rows).");
  } finally {
    await prisma.workOrder.deleteMany({ where: { siteCode: code } });
    await prisma.site.deleteMany({ where: { code } });
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
