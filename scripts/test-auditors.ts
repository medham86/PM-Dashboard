import assert from "node:assert/strict";
import {
  canonicalize,
  computeAllowed,
  joinAuditors,
  nameKeyOf,
  normalizeName,
  splitAuditors,
} from "../src/lib/auditors";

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

// existing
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

// computeAllowed
runCase("computeAllowed: region/sub-region match + whole-region scope", () => {
  const auditors = [
    { id: 1, name: "A1", nameKey: "a1", active: true, source: "account" as const, clerkUserId: "u1" },
    { id: 2, name: "A2", nameKey: "a2", active: true, source: "account" as const, clerkUserId: "u2" },
    { id: 3, name: "ManualX", nameKey: "manualx", active: true, source: "manual" as const, clerkUserId: null },
  ];
  const scopes = [
    { clerkUserId: "u1", nfmRegion: "R1", subRegion: "S1" }, // specific sub
    { clerkUserId: "u2", nfmRegion: "R1", subRegion: null }, // whole region
  ];
  const res = computeAllowed({
    auditors,
    scopes,
    record: { nfmRegion: "R1", subRegion: "S1" },
    currentNames: [],
    showAll: false,
  });
  assert.ok(res.includes("A1"));
  assert.ok(res.includes("A2"));
  assert.ok(res.includes("ManualX"));
});

runCase("computeAllowed: manual names included, legacy names kept", () => {
  const auditors = [
    { id: 1, name: "A1", nameKey: "a1", active: true, source: "account" as const, clerkUserId: "u1" },
    { id: 99, name: "ManualX", nameKey: "manualx", active: true, source: "manual" as const, clerkUserId: null },
  ];
  const scopes = [{ clerkUserId: "u1", nfmRegion: "R1", subRegion: "S1" }];
  const res = computeAllowed({
    auditors,
    scopes,
    record: { nfmRegion: "R1", subRegion: "S2" }, // different subregion
    currentNames: ["LegacyName"],
    showAll: false,
  });
  assert.ok(res.includes("ManualX"));
  assert.ok(res.includes("LegacyName"));
  assert.ok(!res.includes("A1"));
});

runCase("computeAllowed: showAll includes all active account auditors", () => {
  const auditors = [
    { id: 1, name: "A1", nameKey: "a1", active: true, source: "account" as const, clerkUserId: "u1" },
    { id: 2, name: "A2", nameKey: "a2", active: true, source: "account" as const, clerkUserId: "u2" },
  ];
  const scopes = [{ clerkUserId: "u1", nfmRegion: "R1", subRegion: "S1" }];
  const res = computeAllowed({
    auditors,
    scopes,
    record: { nfmRegion: "R2", subRegion: "S9" },
    currentNames: [],
    showAll: true,
  });
  assert.ok(res.includes("A1"));
  assert.ok(res.includes("A2"));
});

// exact-token rename (pure)
runCase("exact-token rename replaces only matching token by nameKey", () => {
  const oldKey = nameKeyOf("Ali");
  const newName = "Ali Ahmed";
  const tokens = splitAuditors("Ali, Mohamed Ali\nSara");
  const keys = tokens.map((t) => nameKeyOf(t));
  assert.ok(keys.includes(oldKey));
  const newTokens = tokens.map((t) => (nameKeyOf(t) === oldKey ? newName : t));
  const joined = joinAuditors(newTokens);
  assert.equal(joined, "Ali Ahmed\nMohamed Ali\nSara");
});

// collision naming simulation
runCase("collision naming: append email prefix when nameKey conflicts", () => {
  const desired = "Ahmed Ali";
  const email = "ahmed.ali@corp.com";
  const prefix = (email.split("@")[0] ?? "").trim() || "clerkid";
  const finalName = `${desired} (${prefix})`;
  assert.equal(finalName, "Ahmed Ali (ahmed.ali)");
  assert.equal(nameKeyOf(finalName), nameKeyOf("Ahmed Ali (ahmed.ali)"));
});

// sync decision logic using injected fake Clerk users list (no Clerk call)
runCase("sync decision logic (injected users): upsert nfm+active, deactivate others", () => {
  type FakeUser = { id: string; publicMetadata: { role?: string }; banned: boolean; firstName?: string | null; lastName?: string | null; email?: string | null };
  const users: FakeUser[] = [
    { id: "u1", publicMetadata: { role: "nfm" }, banned: false, firstName: "A", lastName: "One", email: "a1@x.com" },
    { id: "u2", publicMetadata: { role: "nfm" }, banned: true, firstName: "B", lastName: "Two", email: "b2@x.com" }, // banned -> should not be kept active
    { id: "u3", publicMetadata: { role: "engineer" }, banned: false, firstName: "C", lastName: "Three", email: "c3@x.com" }, // not nfm -> deactivate if existed
  ];
  const decisions: { id: string; action: "upsert" | "deactivate" }[] = [];
  for (const u of users) {
    const role = u.publicMetadata?.role;
    if (role === "nfm" && !u.banned) decisions.push({ id: u.id, action: "upsert" });
    else decisions.push({ id: u.id, action: "deactivate" });
  }
  assert.deepEqual(decisions, [
    { id: "u1", action: "upsert" },
    { id: "u2", action: "deactivate" },
    { id: "u3", action: "deactivate" },
  ]);
});

console.table(results);
const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`${results.length - failed}/${results.length} auditor helper checks passed.`);
process.exit(failed ? 1 : 0);
