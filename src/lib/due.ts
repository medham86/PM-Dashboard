import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { computeDue } from "./due-calc";

/** All PM work orders in `where` (every fiscal year, so history counts), reduced to one due row per site. */
export async function loadDue(where: Prisma.WorkOrderWhereInput, today: Date) {
  const list = await db.workOrder.findMany({
    where: { kind: "PM", ...where },
    orderBy: { fiscalYear: "asc" },
    select: {
      id: true, fiscalYear: true, plannedMonth: true, prevPmDate: true, currentPmDate: true, l1VisitDate: true,
      finalStatus: true, packageStatus: true, createdAt: true, updatedAt: true,
      siteCode: true, nfmRegion: true, subRegion: true, site: { select: { priority: true, siteClass: true } },
    },
  });
  return computeDue(list, today);
}

export function utcToday() {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}
