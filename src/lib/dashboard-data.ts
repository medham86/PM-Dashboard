import type { FinalStatus, PackageStatus, Prisma, VisitMode } from "@prisma/client";
import { db } from "./db";

export interface Row {
  code: string; region: string; sub: string;
  status: FinalStatus | null; pkg: PackageStatus | null; week: number | null;
  planned: Date | null; l1: boolean; l1Mode: VisitMode | null; vf: boolean; pkgDone: boolean;
  priority: string | null; cls: string | null; power: string | null;
  overdue: boolean;
}

/** One lean query; aggregation happens in memory (fine for thousands of rows). */
export async function loadRows(where: Prisma.WorkOrderWhereInput): Promise<Row[]> {
  const list = await db.workOrder.findMany({
    where,
    select: {
      siteCode: true, nfmRegion: true, subRegion: true, finalStatus: true, packageStatus: true, packageWeek: true,
      plannedMonth: true, l1VisitDate: true, l1VisitMode: true, vfVisitDate: true, vfVisitMode: true, packageDate: true,
      site: { select: { priority: true, siteClass: true, powerType: true } },
    },
  });
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return list.map((w) => {
    const l1 = !!(w.l1VisitDate || w.l1VisitMode);
    return {
      code: w.siteCode, region: w.nfmRegion, sub: w.subRegion,
      status: w.finalStatus, pkg: w.packageStatus, week: w.packageWeek,
      planned: w.plannedMonth, l1, l1Mode: w.l1VisitMode, vf: !!(w.vfVisitDate || w.vfVisitMode), pkgDone: !!w.packageDate,
      priority: w.site.priority, cls: w.site.siteClass, power: w.site.powerType,
      // planned month already passed, no L1 visit yet, and not accepted
      overdue: !!w.plannedMonth && w.plannedMonth < monthStart && !l1 && w.finalStatus !== "ACCEPTED",
    };
  });
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export interface Tally { total: number; accepted: number; nok: number; by: Record<FinalStatus | "NONE", number> }

export function tally(rows: Row[], key: (r: Row) => string): Map<string, Tally> {
  const m = new Map<string, Tally>();
  for (const r of rows) {
    const k = key(r);
    const t = m.get(k) ?? { total: 0, accepted: 0, nok: 0, by: { ACCEPTED: 0, REJECTED: 0, PIPELINE_L1: 0, PIPELINE_NFM: 0, NONE: 0 } };
    t.total++;
    t.by[r.status ?? "NONE"]++;
    if (r.status === "ACCEPTED") t.accepted++;
    if (r.pkg === "NOK") t.nok++;
    m.set(k, t);
  }
  return m;
}
