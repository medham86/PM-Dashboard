import { cache } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export type Role = "admin" | "supervisor" | "technician" | "user";
export interface Viewer { id: string; role: Role; name: string }

// Role lives in Clerk: Dashboard > Users > user > Public metadata: { "role": "supervisor" }
export const getViewerOrNull = cache(async (): Promise<Viewer | null> => {
  const u = await currentUser();
  if (!u) return null;
  const r = u.publicMetadata?.role;
  const role: Role = r === "admin" || r === "supervisor" || r === "technician" ? r : "user";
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

/** Admin and supervisor can edit statuses, add sites and export. */
export const canEdit = (v: Viewer) => v.role === "admin" || v.role === "supervisor";

export async function requireEditor() {
  const v = await getViewer();
  if (!canEdit(v)) redirect("/dashboard");
  return v;
}

// Every query on work orders must include this. It is the real permission check.
export async function workOrderScope(v: Viewer): Promise<Prisma.WorkOrderWhereInput> {
  if (v.role === "admin") return {};
  const scopes = await db.userScope.findMany({ where: { clerkUserId: v.id } });
  const or: Prisma.WorkOrderWhereInput[] = scopes.map((s) => ({
    nfmRegion: s.nfmRegion,
    ...(s.subRegion ? { subRegion: s.subRegion } : {}),
  }));
  if (v.role === "technician") or.push({ technicianId: v.id });
  return or.length ? { OR: or } : { id: -1 }; // no scope = sees nothing
}

/** Can this viewer write to this region / sub-region? (used when adding sites) */
export async function canAccessRegion(v: Viewer, region: string, sub: string): Promise<boolean> {
  if (v.role === "admin") return true;
  const scopes = await db.userScope.findMany({ where: { clerkUserId: v.id } });
  return scopes.some((s) => s.nfmRegion === region && (!s.subRegion || s.subRegion === sub));
}
