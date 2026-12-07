import {
  chunkArray,
  computeCoverage,
  dedupeRowsBySite,
  planSiteWrites,
  RESET_CHUNK_SIZE,
} from "../src/lib/reset-core";
import type { ParsedPmRow } from "../src/lib/import/pm-sheet";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

function row(code: string, overrides: Partial<ParsedPmRow> = {}): ParsedPmRow {
  return {
    rowNumber: 1,
    code,
    nfmRegion: "Cairo",
    subRegion: "East",
    priority: "P2",
    siteClass: "HC",
    powerType: "Grid",
    hasGenerator: true,
    prevPmDate: null,
    currentPmDate: null,
    plannedMonth: null,
    l1VisitDate: null,
    l1VisitMode: null,
    vfVisitDate: null,
    vfVisitMode: null,
    packageDate: null,
    packageWeek: null,
    packageStatus: null,
    finalStatus: null,
    pmQi: null,
    nfmAuditor: null,
    pkgIssueDetails: null,
    nfmSnag: null,
    raw: {},
    ...overrides,
  };
}

const chunks = chunkArray(Array.from({ length: 5000 }, (_, i) => i));
check("5000 rows chunk into 5 x 1000", chunks.length === 5 && chunks.every((chunk) => chunk.length === RESET_CHUNK_SIZE));
check("2501 rows chunk into 1000/1000/501", chunkArray(Array.from({ length: 2501 }, (_, i) => i)).map((chunk) => chunk.length).join(",") === "1000,1000,501");

const deduped = dedupeRowsBySite([row("A", { subRegion: "First" }), row("A", { subRegion: "Last" }), row("B")]);
check("duplicate site rows keep the last row", deduped.length === 2 && deduped.find((item) => item.code === "A")?.subRegion === "Last");

const existing = [
  { code: "A", nfmRegion: "Cairo", subRegion: "East", priority: "P2", siteClass: "HC", powerType: "Grid", hasGenerator: true },
  { code: "B", nfmRegion: "Cairo", subRegion: "West", priority: "P2", siteClass: "HC", powerType: "Grid", hasGenerator: true },
];
const plan = planSiteWrites(
  [
    row("A"),
    row("B", { subRegion: "Changed" }),
    row("C"),
  ],
  existing,
);
check("site plan splits new/changed/unchanged", plan.newSites.length === 1 && plan.changedSites.length === 1 && plan.unchangedSites === 1);
check("site plan keeps new code", plan.newSites[0]?.code === "C");
check("site plan detects changed fields", plan.changedSites[0]?.code === "B" && plan.changedSites[0]?.subRegion === "Changed");

const below = computeCoverage(Array.from({ length: 100 }, (_, i) => `S${i}`), new Set(Array.from({ length: 59 }, (_, i) => `S${i}`)));
check("59/100 coverage requires confirmation", below.requiresConfirm && below.percent === 59);
const exact = computeCoverage(Array.from({ length: 100 }, (_, i) => `S${i}`), new Set(Array.from({ length: 60 }, (_, i) => `S${i}`)));
check("60/100 coverage does not require confirmation", !exact.requiresConfirm && exact.percent === 60);
const emptyDb = computeCoverage([], new Set(["S1"]));
check("empty existing FY does not warn", !emptyDb.requiresConfirm && emptyDb.percent === 100);

// Mode A, 5,000 rows split 2,500 new + 2,500 changed: lock+coverage+2 deletes+site load+6 site
// chunks+5 work-order chunks+audit = 17 statements, below the 20-statement target.
const siteStatementChunks = chunkArray(Array.from({ length: 2500 })).length + chunkArray(Array.from({ length: 2500 })).length;
const workOrderStatementChunks = chunkArray(Array.from({ length: 5000 })).length;
const estimatedStatements = 1 + 1 + 2 + 1 + siteStatementChunks + workOrderStatementChunks + 1;
check("5k reset statement estimate is below 20", estimatedStatements < 20, `estimated=${estimatedStatements}`);

const orphanEstimatedStatements = 1 + 1 + 2 + 1 + 2 + siteStatementChunks + workOrderStatementChunks + 1;
check("5k reset with orphan deletion is still below 20", orphanEstimatedStatements < 20, `estimated=${orphanEstimatedStatements}`);

console.log(`\n${passed}/${passed + failed} PASS`);
if (failed > 0) process.exit(1);
