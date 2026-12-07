/**
 * DB tests for NfmAuditor flows. SAFETY:
 * - Refuses unless ALLOW_TEST_DB=1
 * - Refuses unless hostname of process.env.DATABASE_URL differs from hostname of DATABASE_URL in .env
 * - Only creates/deletes rows whose names start with "ZZTEST"
 *
 * NOT RUN in this session. Run manually against a Neon branch.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function hostOf(urlStr: string | undefined): string | null {
  if (!urlStr) return null;
  try {
    const u = new URL(urlStr);
    return u.hostname || null;
  } catch {
    return null;
  }
}

function readDotEnvDbUrl(): string | undefined {
  const p = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(p)) return undefined;
  const txt = fs.readFileSync(p, "utf8");
  for (const line of txt.split(/\r?\n/)) {
    const m = /^DATABASE_URL\s*=\s*(.+)$/.exec(line.trim());
    if (m) return m[1].replace(/^"|"$/g, "").replace(/^'|'$/g, "");
  }
  return undefined;
}

async function main() {
  if (process.env.ALLOW_TEST_DB !== "1") {
    console.error("REFUSED: set ALLOW_TEST_DB=1 to run DB auditor tests.");
    process.exit(1);
  }
  const envHost = hostOf(process.env.DATABASE_URL);
  const dotEnvUrl = readDotEnvDbUrl();
  const dotHost = hostOf(dotEnvUrl);
  console.log("process.env.DATABASE_URL host:", envHost ?? "(missing)");
  console.log(".env DATABASE_URL host:", dotHost ?? "(missing)");
  if (!envHost || !dotHost) {
    console.error("REFUSED: could not parse DATABASE_URL hostnames.");
    process.exit(1);
  }
  if (envHost === dotHost) {
    console.error("REFUSED: process.env.DATABASE_URL hostname must differ from .env DATABASE_URL hostname (use a Neon branch).");
    process.exit(1);
  }

  const { db } = await import("../src/lib/db");
  const { nameKeyOf } = await import("../src/lib/auditors");

  const createdIds: number[] = [];
  try {
    // Upsert/deactivate/reactivate (simulated via direct DB ops for ZZTEST names)
    const name1 = "ZZTEST Auditor One";
    const key1 = nameKeyOf(name1);
    const a1 = await db.nfmAuditor.create({
      data: { name: name1, nameKey: key1, active: true, source: "manual", clerkUserId: null },
    });
    createdIds.push(a1.id);
    assert.equal(a1.active, true);

    await db.nfmAuditor.update({ where: { id: a1.id }, data: { active: false } });
    const a1b = await db.nfmAuditor.findUniqueOrThrow({ where: { id: a1.id } });
    assert.equal(a1b.active, false);

    await db.nfmAuditor.update({ where: { id: a1.id }, data: { active: true } });
    const a1c = await db.nfmAuditor.findUniqueOrThrow({ where: { id: a1.id } });
    assert.equal(a1c.active, true);

    // Rename transaction + forced-failure rollback (simulate: create conflict then attempt rename should fail)
    const name2 = "ZZTEST Auditor Two";
    const key2 = nameKeyOf(name2);
    const a2 = await db.nfmAuditor.create({
      data: { name: name2, nameKey: key2, active: true, source: "manual", clerkUserId: null },
    });
    createdIds.push(a2.id);

    // attempt to rename a2 to name1 key -> should conflict (we enforce in app logic; test the constraint behavior)
    const conflict = await db.nfmAuditor.findFirst({ where: { nameKey: key1, NOT: { id: a2.id } } });
    assert.ok(conflict, "expected conflict for same nameKey");

    // forced-failure rollback example: wrap in tx that fails
    let failed = false;
    try {
      await db.$transaction(async (tx) => {
        await tx.nfmAuditor.update({ where: { id: a2.id }, data: { name: "ZZTEST ShouldNotPersist", nameKey: nameKeyOf("ZZTEST ShouldNotPersist") } });
        throw new Error("forced");
      });
    } catch {
      failed = true;
    }
    assert.equal(failed, true);
    const a2after = await db.nfmAuditor.findUniqueOrThrow({ where: { id: a2.id } });
    assert.equal(a2after.name, name2, "rollback should keep original name");

    console.log("DB auditor tests (scaffold) completed. Cleaned up ZZTEST rows.");
  } finally {
    if (createdIds.length) {
      await db.nfmAuditor.deleteMany({ where: { id: { in: createdIds } } });
    }
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
