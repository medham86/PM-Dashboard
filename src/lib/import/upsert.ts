import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { ParsedPmRow, ParsedPresent } from "./pm-sheet";

export function upserts(r: ParsedPmRow, fy: string, present: ParsedPresent | null): Prisma.PrismaPromise<unknown>[] {
  const site = { nfmRegion: r.nfmRegion, subRegion: r.subRegion, priority: r.priority, siteClass: r.siteClass, powerType: r.powerType, hasGenerator: r.hasGenerator };
  const key = `PM:${r.code}:${fy}`;
  const createData: Record<string, unknown> = {
    key, kind: "PM", fiscalYear: fy, siteCode: r.code,
    nfmRegion: r.nfmRegion, subRegion: r.subRegion,
    prevPmDate: r.prevPmDate, currentPmDate: r.currentPmDate, plannedMonth: r.plannedMonth,
    l1VisitDate: r.l1VisitDate, l1VisitMode: r.l1VisitMode, vfVisitDate: r.vfVisitDate, vfVisitMode: r.vfVisitMode,
    packageDate: r.packageDate, packageWeek: r.packageWeek, packageStatus: r.packageStatus, finalStatus: r.finalStatus,
    pmQi: r.pmQi, nfmAuditor: r.nfmAuditor, pkgIssueDetails: r.pkgIssueDetails, nfmSnag: r.nfmSnag,
    raw: r.raw,
  };
  const updateData: Record<string, unknown> = { nfmRegion: r.nfmRegion, subRegion: r.subRegion };
  if (present) {
    if (present.prevPmDate) updateData.prevPmDate = r.prevPmDate;
    if (present.currentPmDate) updateData.currentPmDate = r.currentPmDate;
    if (present.l1Planned) updateData.plannedMonth = r.plannedMonth;
    if (present.l1Visited) { updateData.l1VisitDate = r.l1VisitDate; updateData.l1VisitMode = r.l1VisitMode; }
    if (present.vfVisited) { updateData.vfVisitDate = r.vfVisitDate; updateData.vfVisitMode = r.vfVisitMode; }
    if (present.packageDate) updateData.packageDate = r.packageDate;
    if (present.packageWeek) updateData.packageWeek = r.packageWeek;
    if (present.packageStatus) updateData.packageStatus = r.packageStatus;
    if (present.finalStatus) updateData.finalStatus = r.finalStatus;
    if (present.pmQi && r.pmQi != null) updateData.pmQi = r.pmQi;
    if (present.nfmAuditor && r.nfmAuditor) updateData.nfmAuditor = r.nfmAuditor;
    if (present.pkgIssueDetails && r.pkgIssueDetails) updateData.pkgIssueDetails = r.pkgIssueDetails;
    if (present.nfmSnag && r.nfmSnag) updateData.nfmSnag = r.nfmSnag;
  } else {
    Object.assign(updateData, {
      prevPmDate: r.prevPmDate, currentPmDate: r.currentPmDate, plannedMonth: r.plannedMonth,
      l1VisitDate: r.l1VisitDate, l1VisitMode: r.l1VisitMode, vfVisitDate: r.vfVisitDate, vfVisitMode: r.vfVisitMode,
      packageDate: r.packageDate, packageWeek: r.packageWeek, packageStatus: r.packageStatus, finalStatus: r.finalStatus,
      pmQi: r.pmQi, nfmAuditor: r.nfmAuditor, pkgIssueDetails: r.pkgIssueDetails, nfmSnag: r.nfmSnag,
    });
  }
  return [
    db.site.upsert({ where: { code: r.code }, create: { code: r.code, ...site }, update: site }),
    db.workOrder.upsert({ where: { key }, create: createData as any, update: updateData as any }),
  ];
}
