import assert from "node:assert/strict";
import { canonicalize, joinAuditors, nameKeyOf, normalizeName, splitAuditors } from "../src/lib/auditors";

type Result = { case: string; status: "PASS" | "FAIL"; evidence: string };
const results: Result[] = [];

function runCase(name: string, fn: () => void) {
  try {
    fn();
    results.push({ case: name, status: "PASS", evidence: "ok" });
  } catch (e) {
    results.push({ case: name, status: "FAIL", evidence: e instanceof Error ? e.message : String(e) });
  }
}

runCase("normalizeName trims/collapses spaces and NFKC", () => {
  assert.equal(normalizeName("  Ahmed\u00A0  Ali  "), "Ahmed Ali");
  assert.equal(nameKeyOf("Ahmed Ali"), "ahmed ali");
});

runCase("splitAuditors handles multiple separators and dedupes", () => {
  assert.deepEqual(splitAuditors("Ahmed Ali, Sara\nOmar; Ahmed  Ali"), ["Ahmed Ali", "Sara", "Omar"]);
});

runCase("joinAuditors joins with newlines", () => {
  assert.equal(joinAuditors(["A", "B"]), "A\nB");
});

runCase("canonicalize maps known names and keeps unknown", () => {
  const list = [
    { name: "Ahmed Ali", nameKey: nameKeyOf("Ahmed Ali") },
    { name: "Sara", nameKey: nameKeyOf("Sara") },
  ];
  const res = canonicalize(["ahmed  ali", "Unknown Guy", "sara"], list);
  assert.deepEqual(res.names, ["Ahmed Ali", "Sara"]);
  assert.deepEqual(res.unknown, ["Unknown Guy"]);
});

console.table(results);
const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`${results.length - failed}/${results.length} auditor helper checks passed.`);
process.exit(failed ? 1 : 0);
