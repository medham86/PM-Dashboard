import type { FinalStatus, Prisma } from "@prisma/client";
import { STATUS_COLOR } from "./labels";

export type SitesParams = {
  fy?: string;
  q?: string;
  region?: string | string[];
  sub?: string | string[];
  priority?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: string;
  per?: string;
  size?: string;
};

function toStrArr(v: string | string[] | undefined): string[] {
  if (v == null) return [];
  if (Array.isArray(v)) return v;
  return [v];
}

export function normalizeRegions(v: string | string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of toStrArr(v)) {
    const s = raw.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= 50) break;
  }
  return out;
}

export type SubPair = { region: string; sub: string };

export function parseSubPairs(v: string | string[] | undefined): SubPair[] {
  const out: SubPair[] = [];
  const seen = new Set<string>();
  for (const raw of toStrArr(v)) {
    const s = raw.trim();
    if (!s) continue;
    if (s.includes("::")) {
      const idx = s.indexOf("::");
      const region = s.slice(0, idx).trim();
      const sub = s.slice(idx + 2).trim();
      if (!region || !sub) continue;
      const key = `${region}::${sub}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ region, sub });
    } else {
      // legacy: sub only, no region info — keep as name-only pair marker not possible; treat as sub with empty region? we handle in builder
      const key = `__legacy__::${s}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ region: "", sub: s });
    }
    if (out.length >= 50) break;
  }
  return out;
}

export function buildGeoWhere(params: { regions: string[]; subPairs: SubPair[] }): Prisma.WorkOrderWhereInput {
  const regions = params.regions.filter(Boolean);
  const pairs = params.subPairs.filter((p) => p.sub);
  if (regions.length === 0 && pairs.length === 0) return {};
  if (regions.length === 0 && pairs.length > 0) {
    const orParts: Prisma.WorkOrderWhereInput[] = pairs.map((p) =>
      p.region ? { nfmRegion: p.region, subRegion: p.sub } : { subRegion: p.sub },
    );
    return orParts.length === 1 ? orParts[0] : { OR: orParts };
  }
  // regions selected
  const regionSet = new Set(regions);
  const pairsForRegions = pairs.filter((p) => p.region && regionSet.has(p.region));
  const subsByRegion = new Map<string, Set<string>>();
  for (const p of pairsForRegions) {
    const set = subsByRegion.get(p.region) ?? new Set<string>();
    set.add(p.sub);
    subsByRegion.set(p.region, set);
  }
  const orParts: Prisma.WorkOrderWhereInput[] = regions.map((r) => {
    const subs = subsByRegion.get(r);
    if (subs && subs.size > 0) {
      return { nfmRegion: r, subRegion: { in: [...subs] } };
    }
    return { nfmRegion: r };
  });
  if (orParts.length === 1) return orParts[0];
  return { OR: orParts };
}

/** Shared by the sites page and the Excel export so they always agree. */
export function sitesWhere(sp: SitesParams, scope: Prisma.WorkOrderWhereInput): Prisma.WorkOrderWhereInput {
  const q = sp.q?.trim();
  const regions = normalizeRegions(sp.region);
  const subPairs = parseSubPairs(sp.sub);
  const priority = sp.priority?.trim();
  const geo = buildGeoWhere({ regions, subPairs });
  return {
    kind: "PM",
    fiscalYear: sp.fy ?? "",
    AND: [scope, geo],
    ...(q ? { siteCode: { startsWith: q, mode: "insensitive" as const } } : {}),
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
