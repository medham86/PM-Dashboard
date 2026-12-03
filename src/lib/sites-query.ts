import type { FinalStatus, Prisma } from "@prisma/client";
import { STATUS_COLOR } from "./labels";

export type SitesParams = { fy?: string; q?: string; region?: string; status?: string };

/** Shared by the sites page and the Excel export so they always agree. */
export function sitesWhere(sp: SitesParams, scope: Prisma.WorkOrderWhereInput): Prisma.WorkOrderWhereInput {
  const q = sp.q?.trim();
  return {
    kind: "PM",
    fiscalYear: sp.fy ?? "",
    AND: [scope],
    // "311" matches every code that STARTS with 311
    ...(q ? { siteCode: { startsWith: q, mode: "insensitive" } } : {}),
    ...(sp.region ? { nfmRegion: sp.region } : {}),
    ...(sp.status === "NONE"
      ? { finalStatus: null }
      : sp.status && sp.status in STATUS_COLOR
        ? { finalStatus: sp.status as FinalStatus }
        : {}),
  };
}
