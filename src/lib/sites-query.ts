import type { FinalStatus, Prisma } from "@prisma/client";
import { STATUS_COLOR } from "./labels";

export type SitesParams = {
  fy?: string;
  q?: string;
  region?: string;
  sub?: string;
  priority?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: string;
  per?: string;
  size?: string;
};

/** Shared by the sites page and the Excel export so they always agree. */
export function sitesWhere(sp: SitesParams, scope: Prisma.WorkOrderWhereInput): Prisma.WorkOrderWhereInput {
  const q = sp.q?.trim();
  const region = sp.region?.trim();
  const sub = sp.sub?.trim();
  const priority = sp.priority?.trim();
  return {
    kind: "PM",
    fiscalYear: sp.fy ?? "",
    AND: [scope],
    ...(q ? { siteCode: { startsWith: q, mode: "insensitive" as const } } : {}),
    ...(region ? { nfmRegion: region } : {}),
    ...(sub ? { subRegion: sub } : {}),
    ...(priority === "NONE"
      ? { site: { is: { priority: null } } }
      : priority
        ? { site: { is: { priority } } }
        : {}),
    ...(sp.status === "NONE"
      ? { finalStatus: null }
      : sp.status && sp.status in STATUS_COLOR
        ? { finalStatus: sp.status as FinalStatus }
        : {}),
  };
}

export type SortKey =
  | "code"
  | "region"
  | "sub"
  | "priority"
  | "power"
  | "planned"
  | "l1"
  | "pmqi"
  | "pkg"
  | "status";

export function parseSortDir(dir: string | undefined): "asc" | "desc" {
  return dir === "desc" ? "desc" : "asc";
}

export function parseSize(raw: string | undefined, fallback = 25): number {
  const n = Number(raw);
  if (n === 10 || n === 25 || n === 50 || n === 100) return n;
  return fallback;
}

const FINAL_STATUS_ORDER: Record<string, number> = {
  REJECTED: 0,
  PIPELINE_L1: 1,
  PIPELINE_NFM: 2,
  ACCEPTED: 3,
};

const PKG_ORDER: Record<string, number> = {
  OK: 0,
  NOK: 1,
};

function priorityRank(p: string | null | undefined): number {
  if (!p) return 999;
  const m = /^P(\d+)$/i.exec(p.trim());
  if (m) return Number(m[1]);
  return 998;
}

/** Build a Prisma orderBy for simple (non-natural-code) sorts. For "code" use getNaturalOrderByIds path. */
export function buildOrderBy(sort: SortKey | undefined, dir: "asc" | "desc"): Prisma.WorkOrderOrderByWithRelationInput[] {
  const d = dir;
  switch (sort) {
    case "region":
      return [{ nfmRegion: d }, { siteCode: "asc" }, { id: "asc" }];
    case "sub":
      return [{ subRegion: d }, { siteCode: "asc" }, { id: "asc" }];
    case "priority":
      // nulls last handled in JS re-order for natural path; for Prisma try nulls last if supported by nested
      return [{ site: { priority: { sort: d, nulls: "last" } } }, { siteCode: "asc" }, { id: "asc" }];
    case "power":
      return [{ site: { powerType: { sort: d, nulls: "last" } } }, { siteCode: "asc" }, { id: "asc" }];
    case "planned":
      return [{ plannedMonth: { sort: d, nulls: "last" } }, { siteCode: "asc" }, { id: "asc" }];
    case "l1":
      return [{ l1VisitDate: { sort: d, nulls: "last" } }, { siteCode: "asc" }, { id: "asc" }];
    case "pmqi":
      return [{ pmQi: { sort: d, nulls: "last" } }, { siteCode: "asc" }, { id: "asc" }];
    case "pkg":
      return [{ packageStatus: { sort: d, nulls: "last" } }, { siteCode: "asc" }, { id: "asc" }];
    case "status":
      return [{ finalStatus: { sort: d, nulls: "last" } }, { siteCode: "asc" }, { id: "asc" }];
    case "code":
    default:
      return [{ siteCode: d }, { id: "asc" }];
  }
}

export function getSortKey(raw: string | undefined): SortKey | undefined {
  const v = (raw ?? "").trim();
  if (v === "code" || v === "region" || v === "sub" || v === "priority" || v === "power" || v === "planned" || v === "l1" || v === "pmqi" || v === "pkg" || v === "status") return v;
  return undefined;
}

export { FINAL_STATUS_ORDER, PKG_ORDER, priorityRank };

