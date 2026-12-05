import type { Prisma } from "@prisma/client";

export type Role = "admin" | "nfm" | "supervisor" | "engineer";
export interface Viewer { id: string; role: Role; name: string }
export interface ScopeRow { nfmRegion: string; subRegion: string | null }

export function normalizeRole(raw: unknown): Role {
  if (raw === "admin" || raw === "nfm" || raw === "supervisor" || raw === "engineer") return raw;
  return "engineer";
}

export const seesAllRegions = (v: Viewer) => v.role === "admin" || v.role === "supervisor";
export const canEditRecords = (v: Viewer) => v.role === "admin" || v.role === "nfm";
export const canExport = (_v: Viewer) => true;
export const canImport = (v: Viewer) => v.role === "admin";
export const canManageUsers = (v: Viewer) => v.role === "admin";

export const canEdit = canEditRecords;

export async function workOrderScope(v: Viewer, scopes: ScopeRow[]): Promise<Prisma.WorkOrderWhereInput> {
  if (seesAllRegions(v)) return {};
  const or: Prisma.WorkOrderWhereInput[] = scopes.map((s) => ({
    nfmRegion: s.nfmRegion,
    ...(s.subRegion ? { subRegion: s.subRegion } : {}),
  }));
  if (v.role === "engineer") or.push({ technicianId: v.id });
  return or.length ? { OR: or } : { id: -1 };
}

export async function canAccessRegion(v: Viewer, region: string, sub: string, scopes: ScopeRow[]): Promise<boolean> {
  if (v.role === "admin") return true;
  if (v.role === "nfm") {
    return scopes.some((s) => s.nfmRegion === region && (!s.subRegion || s.subRegion === sub));
  }
  return false;
}
