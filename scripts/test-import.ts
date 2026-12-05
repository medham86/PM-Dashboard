import "dotenv/config";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";

if (process.env.ALLOW_TEST_DB !== "1") {
  console.error("REFUSED: set ALLOW_TEST_DB=1 to run import tests against the current database.");
  process.exit(1);
}

type Result = { case: string; status: "PASS" | "FAIL"; evidence: string };
const results: Result[] = [];
const FY = "FY99-00";
const RUN = `ZZTEST${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
const codes = {
  partial: `${RUN}P1`,
  blank: `${RUN}B1`,
  qi0: `${RUN}Q1`,
  qi1: `${RUN}Q2`,
  qi2: `${RUN}Q3`,
  qi3: `${RUN}Q4`,
  qi4: `${RUN}Q5`,
  qi5: `${RUN}Q6`,
  qi6: `${RUN}Q7`,
  text: `${RUN}T1`,
  trunc: `${RUN}T2`,
};
const allCodes = Object.values(codes);

async function makeWorkbook(headers: string[], rows: (ExcelJS.CellValue | null)[][], percentCells: { row: number; col: number }[] = []) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("PM");
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  for (const cell of percentCells) ws.getCell(cell.row, cell.col).numFmt = "0%";
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

async function main() {
  const { db } = await import("../src/lib/db");
  const { parsePmWorkbook } = await import("../src/lib/import/pm-sheet");
  const { upserts } = await import("../src/lib/import/upsert");
  const { buildPmWorkbook } = await import("../src/lib/excel");

  async function seed(code: string, data: Record<string, unknown>) {
    await db.site.upsert({
      where: { code },
      create: { code, nfmRegion: "R1", subRegion: "S1", priority: "P2", siteClass: "HC", powerType: "Grid" },
      update: {},
    });
    await db.workOrder.create({
      data: {
        key: `PM:${code}:${FY}`, kind: "PM", fiscalYear: FY, siteCode: code,
        nfmRegion: "R1", subRegion: "S1", ...data,
      },
    });
  }

  async function read(code: string) {
    return db.workOrder.findUnique({ where: { key: `PM:${code}:${FY}` }, include: { site: true } });
  }

  async function apply(buf: Buffer) {
    const parsed = await parsePmWorkbook(buf, FY);
    assert.ok(parsed.present, "parse returned no present flags");
    await db.$transaction(parsed.rows.flatMap((r) => upserts(r, FY, parsed.present)));
    return parsed;
  }

  async function runCase(name: string, fn: () => Promise<string>) {
    try {
      results.push({ case: name, status: "PASS", evidence: await fn() });
    } catch (e) {
      results.push({ case: name, status: "FAIL", evidence: e instanceof Error ? e.message : String(e) });
    }
  }

  const [existingOrders, existingSites] = await Promise.all([
    db.workOrder.count({ where: { siteCode: { in: allCodes } } }),
    db.site.count({ where: { code: { in: allCodes } } }),
  ]);
  if (existingOrders || existingSites) throw new Error(`Refusing to run: test codes already exist (${existingOrders} work orders, ${existingSites} sites).`);

  try {
    await runCase("a. partial sheet preserves dates", async () => {
      const prev = new Date(Date.UTC(2024, 0, 15));
      const current = new Date(Date.UTC(2025, 0, 16));
      const planned = new Date(Date.UTC(2025, 2, 1));
      await seed(codes.partial, { prevPmDate: prev, currentPmDate: current, plannedMonth: planned });
      const buf = await makeWorkbook(
        ["Site", "NFM Region", "Sub Region", "Final Status"],
        [[codes.partial, "R1", "S1", "Accepted"]],
      );
      const parsed = await apply(buf);
      const after = await read(codes.partial);
      assert.ok(after);
      assert.equal(parsed.present.prevPmDate, false);
      assert.equal(parsed.present.currentPmDate, false);
      assert.equal(parsed.present.l1Planned, false);
      assert.equal(after.prevPmDate!.toISOString(), prev.toISOString());
      assert.equal(after.currentPmDate!.toISOString(), current.toISOString());
      assert.equal(after.plannedMonth!.toISOString(), planned.toISOString());
      return "present flags false; prev/current/planned unchanged";
    });

    await runCase("b. empty NFM cells do not erase; non-empty overwrite", async () => {
      await seed(codes.blank, {
        pmQi: 88, nfmAuditor: "OLD AUD", pkgIssueDetails: "OLD\nISSUE", nfmSnag: "OLD\nSNAG",
      });
      const headers = ["Site", "NFM Region", "Sub Region", "Final Status", "PM-QI %", "NFM Auditor", "PKG Issue Details", "NFM Snag"];
      const blankBuf = await makeWorkbook(headers, [[codes.blank, "R1", "S1", "Accepted", null, null, null, null]]);
      await apply(blankBuf);
      const afterBlank = await read(codes.blank);
      assert.equal(afterBlank?.pmQi, 88);
      assert.equal(afterBlank?.nfmAuditor, "OLD AUD");
      assert.equal(afterBlank?.pkgIssueDetails, "OLD\nISSUE");
      assert.equal(afterBlank?.nfmSnag, "OLD\nSNAG");
      const filledBuf = await makeWorkbook(headers, [[codes.blank, "R1", "S1", "Accepted", 91.5, "NEW AUD", "NEW\nISSUE", "NEW\nSNAG"]]);
      await apply(filledBuf);
      const afterFilled = await read(codes.blank);
      assert.equal(afterFilled?.pmQi, 91.5);
      assert.equal(afterFilled?.nfmAuditor, "NEW AUD");
      assert.equal(afterFilled?.pkgIssueDetails, "NEW\nISSUE");
      assert.equal(afterFilled?.nfmSnag, "NEW\nSNAG");
      return "blank preserved 88/OLD values; non-empty overwrote to 91.5/NEW values";
    });

    await runCase("c. PM-QI formats and warning", async () => {
      const qiCodes = [codes.qi0, codes.qi1, codes.qi2, codes.qi3, codes.qi4, codes.qi5, codes.qi6];
      const inputs: (ExcelJS.CellValue | null)[] = ["75%", 0.75, 75, "75.5", null, "n/a", 120];
      const rows = qiCodes.map((code, i) => [code, "R1", "S1", "Accepted", inputs[i]] as (ExcelJS.CellValue | null)[]);
      const buf = await makeWorkbook(["Site", "NFM Region", "Sub Region", "Final Status", "PM-QI %"], rows, [{ row: 3, col: 5 }]);
      const parsed = await apply(buf);
      assert.equal(parsed.errors.length, 0);
      assert.equal(parsed.warnings.length, 1);
      assert.equal(parsed.warnings[0].key, "warn_pmqi_range");
      const values = await Promise.all(qiCodes.map(async (code) => (await read(code))?.pmQi ?? null));
      assert.deepEqual(values, [75, 75, 75, 75.5, null, null, null]);
      return '75%->75; 0.75 formatted %->75; 75->75; "75.5"->75.5; blank/n/a->null; 120->null + warning';
    });

    await runCase("d. multi-line snag survives import -> export -> re-import", async () => {
      const snag = "Line 1\nLine 2\n\nLine 4";
      const buf = await makeWorkbook(
        ["Site", "NFM Region", "Sub Region", "Final Status", "NFM Snag"],
        [[codes.text, "R1", "S1", "Accepted", snag]],
      );
      await apply(buf);
      const row = await read(codes.text);
      assert.equal(row?.nfmSnag, snag);
      const exported = await buildPmWorkbook([row!], FY, false);
      const exportedBuf = Buffer.from(exported);
      const reparsed = await parsePmWorkbook(exportedBuf, FY);
      assert.equal(reparsed.errors.length, 0);
      assert.equal(reparsed.rows[0]?.nfmSnag, snag);
      await apply(exportedBuf);
      assert.equal((await read(codes.text))?.nfmSnag, snag);
      return "line breaks identical in parsed export and DB after re-import";
    });

    await runCase("e. exported file re-imports with zero errors", async () => {
      const row = await read(codes.text);
      const exported = Buffer.from(await buildPmWorkbook([row!], FY, false));
      const parsed = await parsePmWorkbook(exported, FY);
      assert.equal(parsed.errors.length, 0);
      assert.equal(parsed.warnings.length, 0);
      return `rows=${parsed.rows.length}; errors=0; warnings=0`;
    });

    await runCase("f. truncation is a warning and text is capped", async () => {
      const long = "x".repeat(5100);
      const buf = await makeWorkbook(
        ["Site", "NFM Region", "Sub Region", "Final Status", "NFM Snag"],
        [[codes.trunc, "R1", "S1", "Accepted", long]],
      );
      const parsed = await apply(buf);
      assert.equal(parsed.errors.length, 0);
      assert.ok(parsed.warnings.some((w) => w.key === "warn_text_truncated"));
      const after = await read(codes.trunc);
      assert.equal(after?.nfmSnag?.length, 5000);
      return "errors=0; warn_text_truncated; stored length=5000";
    });
  } finally {
    await db.workOrder.deleteMany({ where: { siteCode: { in: allCodes } } });
    await db.site.deleteMany({ where: { code: { in: allCodes } } });
    await db.$disconnect();
  }

  console.table(results);
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`${results.length - failed}/${results.length} import checks passed; cleaned ${allCodes.length} ZZTEST rows.`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
