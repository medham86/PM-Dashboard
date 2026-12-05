import assert from "node:assert/strict";
import {
  canAccessRegion,
  canEdit,
  canEditRecords,
  canExport,
  canImport,
  canManageUsers,
  normalizeRole,
  seesAllRegions,
  workOrderScope,
  type Viewer,
} from "../src/lib/permissions";

type Row = { check: string; status: "PASS" | "FAIL"; evidence: string };
const results: Row[] = [];

function check(name: string, fn: () => void | Promise<void>, evidence: string) {
  return Promise.resolve()
    .then(fn)
    .then(() => results.push({ check: name, status: "PASS", evidence }))
    .catch((e: unknown) => results.push({ check: name, status: "FAIL", evidence: `${e instanceof Error ? e.message : String(e)} | expected: ${evidence}` }));
}

const viewer = (role: Viewer["role"]): Viewer => ({ id: `user-${role}`, role, name: role });
const scopes = [
  { nfmRegion: "R1", subRegion: "S1" },
  { nfmRegion: "R2", subRegion: null },
];

async function main() {
  await check("normalizeRole keeps supervisor", () => {
    assert.equal(normalizeRole("supervisor"), "supervisor");
  }, "supervisor -> supervisor");

  await check("normalizeRole legacy values", () => {
    assert.equal(normalizeRole("technician"), "engineer");
    assert.equal(normalizeRole("user"), "engineer");
    assert.equal(normalizeRole(undefined), "engineer");
    assert.equal(normalizeRole("admin"), "admin");
    assert.equal(normalizeRole("nfm"), "nfm");
    assert.equal(normalizeRole("engineer"), "engineer");
  }, "technician/user/missing -> engineer; valid roles unchanged");

  await check("seesAllRegions", () => {
    assert.equal(seesAllRegions(viewer("admin")), true);
    assert.equal(seesAllRegions(viewer("supervisor")), true);
    assert.equal(seesAllRegions(viewer("nfm")), false);
    assert.equal(seesAllRegions(viewer("engineer")), false);
  }, "admin+supervisor true; nfm+engineer false");

  await check("canEditRecords/canEdit", () => {
    assert.equal(canEditRecords(viewer("admin")), true);
    assert.equal(canEditRecords(viewer("nfm")), true);
    assert.equal(canEditRecords(viewer("supervisor")), false);
    assert.equal(canEditRecords(viewer("engineer")), false);
    assert.equal(canEdit(viewer("supervisor")), false);
  }, "admin+nfm true; supervisor+engineer false");

  await check("canExport", () => {
    for (const role of ["admin", "nfm", "supervisor", "engineer"] as const) assert.equal(canExport(viewer(role)), true);
  }, "all roles true");

  await check("canImport/canManageUsers", () => {
    for (const role of ["admin", "nfm", "supervisor", "engineer"] as const) {
      const expected = role === "admin";
      assert.equal(canImport(viewer(role)), expected);
      assert.equal(canManageUsers(viewer(role)), expected);
    }
  }, "admin only");

  await check("workOrderScope admin/supervisor", async () => {
    assert.deepEqual(await workOrderScope(viewer("admin"), scopes), {});
    assert.deepEqual(await workOrderScope(viewer("supervisor"), scopes), {});
  }, "both {} = all regions");

  await check("workOrderScope nfm", async () => {
    assert.deepEqual(await workOrderScope(viewer("nfm"), scopes), {
      OR: [{ nfmRegion: "R1", subRegion: "S1" }, { nfmRegion: "R2" }],
    });
  }, "scoped OR only");

  await check("workOrderScope engineer", async () => {
    assert.deepEqual(await workOrderScope(viewer("engineer"), scopes), {
      OR: [{ nfmRegion: "R1", subRegion: "S1" }, { nfmRegion: "R2" }, { technicianId: "user-engineer" }],
    });
  }, "scoped OR + technicianId");

  await check("workOrderScope no scopes", async () => {
    assert.deepEqual(await workOrderScope(viewer("nfm"), []), { id: -1 });
    assert.deepEqual(await workOrderScope(viewer("engineer"), []), { OR: [{ technicianId: "user-engineer" }] });
  }, "nfm none -> id -1; engineer keeps own assignments");

  await check("canAccessRegion", async () => {
    assert.equal(await canAccessRegion(viewer("admin"), "R9", "S9", []), true);
    assert.equal(await canAccessRegion(viewer("supervisor"), "R1", "S1", scopes), false);
    assert.equal(await canAccessRegion(viewer("engineer"), "R1", "S1", scopes), false);
    assert.equal(await canAccessRegion(viewer("nfm"), "R1", "S1", scopes), true);
    assert.equal(await canAccessRegion(viewer("nfm"), "R2", "any", scopes), true);
    assert.equal(await canAccessRegion(viewer("nfm"), "R1", "S2", scopes), false);
  }, "admin true; nfm scoped; supervisor/engineer false");

  console.table(results);
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`${results.length - failed}/${results.length} role checks passed`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
