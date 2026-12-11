import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { ParsedPmRow, ParsedPresent } from "./pm-sheet";

export type UpsertOpts = {
  overwriteManual?: boolean;
  siteManual?: string[];
  woManual?: string[];
};

export function upserts(r: ParsedPmRow, fy: string, present: ParsedPresent | null, opts?: UpsertOpts): Prisma.PrismaPromise<unknown>[] {
  const siteManual = opts?.siteManual ?? [];
  const woManual = opts?.woManual ?? [];
  const overwrite = opts?.overwriteManual === true;
  const canSetSite = (field: string) => overwrite || !siteManual.includes(field);
  const canSetWo = (field: string) => overwrite || !woManual.includes(field);

  const siteData: any = {};
  if (canSetSite("region")) siteData.nfmRegion = r.nfmRegion;
  if (canSetSite("subRegion")) siteData.subRegion = r.subRegion;
  if (canSetSite("priority")) siteData.priority = r.priority;
  if (canSetSite("siteClass")) siteData.siteClass = r.siteClass;
  if (canSetSite("powerType")) siteData.powerType = r.powerType;
  if (canSetSite("hasGenerator")) siteData.hasGenerator = r.hasGenerator;
  if (overwrite && siteManual.length > 0) {
    // remove overwritten fields from manualFields (best effort; we don't know exact list here, caller can handle audit)
    siteData.manualFields = siteManual.filter((f) => !["region", "subRegion", "priority", "siteClass", "powerType", "hasGenerator"].includes(f) || !canSetSite(f) === false ? false : true);
  }
  // simpler: let caller clear; but easier to compute: if overwrite, clear those site fields from manualFields
  if (overwrite) {
    const cleared = new Set<string>();
    if (siteManual.includes("region")) cleared.add("region");
    if (siteManual.includes("subRegion")) cleared.add("subRegion");
    if (siteManual.includes("priority")) cleared.add("priority");
    if (siteManual.includes("siteClass")) cleared.add("siteClass");
    if (siteManual.includes("powerType")) cleared.add("powerType");
    siteData.manualFields = siteManual.filter((f) => !cleared.has(f));
  }

  const createData: Record<string, unknown> = {
    key: `PM:${r.code}:${fy}`, kind: "PM", fiscalYear: fy, siteCode: r.code,
    nfmRegion: r.nfmRegion, subRegion: r.subRegion,
    prevPmDate: r.prevPmDate, currentPmDate: r.currentPmDate, plannedMonth: r.plannedMonth,
    l1VisitDate: r.l1VisitDate, l1VisitMode: r.l1VisitMode, vfVisitDate: r.vfVisitDate, vfVisitMode: r.vfVisitMode,
    packageDate: r.packageDate, packageWeek: r.packageWeek, packageStatus: r.packageStatus, finalStatus: r.finalStatus,
    pmQi: r.pmQi, nfmAuditor: r.nfmAuditor, pkgIssueDetails: r.pkgIssueDetails, nfmSnag: r.nfmSnag,
    raw: r.raw,
  };
  const updateData: Record<string, unknown> = {};
  if (canSetSite("region")) updateData.nfmRegion = r.nfmRegion;
  if (canSetSite("subRegion")) updateData.subRegion = r.subRegion;
  const setIf = (field: string, key: string, val: any) => { if (canSetWo(field)) updateData[key] = val; };
  if (present) {
    if (present.prevPmDate) setIf("prevPmDate", "prevPmDate", r.prevPmDate);
    if (present.currentPmDate) setIf("currentPmDate", "currentPmDate", r.currentPmDate);
    if (present.l1Planned) setIf("plannedMonth", "plannedMonth", r.plannedMonth);
    if (present.l1Visited) { setIf("l1VisitDate", "l1VisitDate", r.l1VisitDate); setIf("l1VisitMode", "l1VisitMode", r.l1VisitMode); }
    if (present.vfVisited) { setIf("vfVisitDate", "vfVisitDate", r.vfVisitDate); setIf("vfVisitMode", "vfVisitMode", r.vfVisitMode); }
    if (present.packageDate) setIf("packageDate", "packageDate", r.packageDate);
    if (present.packageWeek) setIf("packageWeek", "packageWeek", r.packageWeek);
    if (present.packageStatus) setIf("packageStatus", "packageStatus", r.packageStatus);
    if (present.finalStatus) setIf("finalStatus", "finalStatus", r.finalStatus);
    if (present.pmQi && r.pmQi != null) setIf("pmQi", "pmQi", r.pmQi);
    if (present.nfmAuditor && r.nfmAuditor) setIf("nfmAuditor", "nfmAuditor", r.nfmAuditor);
    if (present.pkgIssueDetails && r.pkgIssueDetails) setIf("pkgIssueDetails", "pkgIssueDetails", r.pkgIssueDetails);
    if (present.nfmSnag && r.nfmSnag) setIf("nfmSnag", "nfmSnag", r.nfmSnag);
  } else {
    setIf("prevPmDate", "prevPmDate", r.prevPmDate);
    setIf("currentPmDate", "currentPmDate", r.currentPmDate);
    setIf("plannedMonth", "plannedMonth", r.plannedMonth);
    setIf("l1VisitDate", "l1VisitDate", r.l1VisitDate);
    setIf("l1VisitMode", "l1VisitMode", r.l1VisitMode);
    setIf("vfVisitDate", "vfVisitDate", r.vfVisitDate);
    setIf("vfVisitMode", "vfVisitMode", r.vfVisitMode);
    setIf("packageDate", "packageDate", r.packageDate);
    setIf("packageWeek", "packageWeek", r.packageWeek);
    setIf("packageStatus", "packageStatus", r.packageStatus);
    setIf("finalStatus", "finalStatus", r.finalStatus);
    setIf("pmQi", "pmQi", r.pmQi);
    setIf("nfmAuditor", "nfmAuditor", r.nfmAuditor);
    setIf("pkgIssueDetails", "pkgIssueDetails", r.pkgIssueDetails);
    setIf("nfmSnag", "nfmSnag", r.nfmSnag);
  }
  if (overwrite && woManual.length > 0) {
    const woCleared = new Set(woManual);
    updateData.manualFields = woManual.filter(() => false); // will be set below properly
  }
  if (overwrite) {
    updateData.manualFields = woManual.filter((f) => false);
    // recompute: keep only those not overwritten? easier: set to [] for overwritten set we touched; but better track
    const allWoFields = ["prevPmDate","currentPmDate","plannedMonth","l1VisitDate","l1VisitMode","vfVisitDate","vfVisitMode","packageDate","packageWeek","packageStatus","finalStatus","pmQi","nfmAuditor","pkgIssueDetails","nfmSnag"];
    updateData.manualFields = woManual.filter((f) => !allWoFields.includes(f));
  }

  return [
    db.site.upsert({ where: { code: r.code }, create: { code: r.code, nfmRegion: r.nfmRegion, subRegion: r.subRegion, priority: r.priority, siteClass: r.siteClass, powerType: r.powerType, hasGenerator: r.hasGenerator }, update: siteData }),
    db.workOrder.upsert({ where: { key: `PM:${r.code}:${fy}` }, create: createData as any, update: updateData as any }),
  ];
}
