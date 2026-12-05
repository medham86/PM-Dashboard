import { cache } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { db } from "./db";
import {
  canAccessRegion as canAccessRegionForScopes,
  canEditRecords as canEditRecordsLocal,
  normalizeRole,
  workOrderScope as workOrderScopeForScopes,
} from "./permissions";
import type { Prisma } from "@prisma/client";

export type { Role, ScopeRow, Viewer } from "./permissions";
export {
  canEdit,
  canEditRecords,
  canExport,
  canImport,
  canManageUsers,
  normalizeRole,
  seesAllRegions,
} from "./permissions";
import type { Viewer } from "./permissions";
import { seesAllRegions } from "./permissions";

export const getViewerOrNull = cache(async (): Promise<Viewer | null> => {
  const u = await currentUser();
  if (!u) return null;
  const raw = u.publicMetadata?.role;
  const role = normalizeRole(raw);
  return { id: u.id, role, name: u.fullName ?? u.primaryEmailAddress?.emailAddress ?? "" };
});

export async function getViewer(): Promise<Viewer> {
  const v = await getViewerOrNull();
  if (!v) redirect("/sign-in");
  return v;
}

export async function requireAdmin() {
  const v = await getViewer();
  if (v.role !== "admin") redirect("/dashboard");
  return v;
}

export async function requireEditor() {
  const v = await getViewer();
  if (!canEditRecordsLocal(v)) redirect("/dashboard");
  return v;
}

export async function workOrderScope(v: Viewer): Promise<Prisma.WorkOrderWhereInput> {
  const scopes = seesAllRegions(v) ? [] : await db.userScope.findMany({ where: { clerkUserId: v.id } });
  return workOrderScopeForScopes(v, scopes);
}

export async function canAccessRegion(v: Viewer, region: string, sub: string): Promise<boolean> {
  const scopes = v.role === "nfm" ? await db.userScope.findMany({ where: { clerkUserId: v.id } }) : [];
  return canAccessRegionForScopes(v, region, sub, scopes);
}
