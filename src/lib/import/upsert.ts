import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { ParsedPmRow, ParsedPresent } from "./pm-sheet";

export type UpsertOpts = {
  overwriteManual?: boolean;
  siteManual?: string[];
  woManual?: string[];
};

const SITE_MANUAL_KEYS = ["region", "subRegion", "priority", "siteClass", "powerType"] as const;
const WO_MANUAL_KEYS = [
  "plannedMonth",
  "prevPmDate",
  "currentPmDate",
  "l1VisitDate",
  "l1VisitMode",
  "vfVisitDate",
  "vfVisitMode",
  "packageDate",
  "packageWeek",
] as const;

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
  if (canSetSite("powerType")) {
    siteData.powerType = r.powerType;
    siteData.hasGenerator = r.hasGenerator;
  } else if (canSetSite("hasGenerator")) {
    siteData.hasGenerator = r.hasGenerator;
  }

  if (overwrite) {
    // remove any site manual keys that we are overwriting (we're applying Excel values)
    const cleared = new Set<string>();
    for (const k of SITE_MANUAL_KEYS) {
      if (siteManual.includes(k)) cleared.add(k);
    }
    siteData.manualFields = siteManual.filter((f) => !cleared.has(f));
  }

  const key = `PM:${r.code}:${fy}`;
  const createData: Record<string, unknown> = {
    key,
    kind: "PM",
    fiscalYear: fy,
    siteCode: r.code,
    nfmRegion: r.nfmRegion,
    subRegion: r.subRegion,
    prevPmDate: r.prevPmDate,
    currentPmDate: r.currentPmDate,
    plannedMonth: r.plannedMonth,
    l1VisitDate: r.l1VisitDate,
    l1VisitMode: r.l1VisitMode,
    vfVisitDate: r.vfVisitDate,
    vfVisitMode: r.vfVisitMode,
    packageDate: r.packageDate,
    packageWeek: r.packageWeek,
    packageStatus: r.packageStatus,
    finalStatus: r.finalStatus,
    pmQi: r.pmQi,
    nfmAuditor: r.nfmAuditor,
    pkgIssueDetails: r.pkgIssueDetails,
    nfmSnag: r.nfmSnag,
    raw: r.raw,
  };

  const updateData: Record<string, unknown> = {};
  if (canSetSite("region")) updateData.nfmRegion = r.nfmRegion;
  if (canSetSite("subRegion")) updateData.subRegion = r.subRegion;

  const setIf = (field: string, dbKey: string, val: any) => {
    if (canSetWo(field)) updateData[dbKey] = val;
  };

  if (present) {
    if (present.prevPmDate) setIf("prevPmDate", "prevPmDate", r.prevPmDate);
    if (present.currentPmDate) setIf("currentPmDate", "currentPmDate", r.currentPmDate);
    if (present.l1Planned) setIf("plannedMonth", "plannedMonth", r.plannedMonth);
    if (present.l1Visited) {
      setIf("l1VisitDate", "l1VisitDate", r.l1VisitDate);
      setIf("l1VisitMode", "l1VisitMode", r.l1VisitMode);
    }
    if (present.vfVisited) {
      setIf("vfVisitDate", "vfVisitDate", r.vfVisitDate);
      setIf("vfVisitMode", "vfVisitMode", r.vfVisitMode);
    }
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

  if (overwrite) {
    const clearedWo = new Set<string>();
    for (const k of WO_MANUAL_KEYS) {
      if (woManual.includes(k)) clearedWo.add(k);
    }
    updateData.manualFields = woManual.filter((f) => !clearedWo.has(f));
  }

  return [
    db.site.upsert({
      where: { code: r.code },
      create: { code: r.code, nfmRegion: r.nfmRegion, subRegion: r.subRegion, priority: r.priority, siteClass: r.siteClass, powerType: r.powerType, hasGenerator: r.hasGenerator },
      update: siteData,
    }),
    db.workOrder.upsert({ where: { key }, create: createData as any, update: updateData as any }),
  ];
}
