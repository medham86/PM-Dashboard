"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getViewerOrNull } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { nameKeyOf, normalizeName, splitAuditors, joinAuditors } from "@/lib/auditors";
import { syncAllNfmFromClerk } from "@/lib/auditors-sync";

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

async function requireAdminAction() {
  const v = await getViewerOrNull();
  if (!v || v.role !== "admin") return { ok: false as const, message: (await getT()).t("err_forbidden") };
  return { ok: true as const, viewer: v };
}

export async function syncAuditorsAction(): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  try {
    const res = await syncAllNfmFromClerk();
    try {
      await db.auditLog.create({
        data: { action: "AUDITOR_SYNCED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: JSON.stringify(res).slice(0, 500) },
      });
    } catch (e) {
      console.error("audit log failed:", e);
    }
    revalidatePath("/admin/auditors");
    revalidatePath("/admin/users");
    revalidatePath("/dashboard");
    return { ok: true, message: t("aud_sync_done", { a: res.added, u: res.updated, d: res.deactivated }) };
  } catch (e) {
    console.error("syncAuditorsAction failed:", e);
    return { ok: false, message: t("users_err_clerk", { msg: "sync failed" }) };
  }
}

export async function addManualAuditorAction(name: string): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  const n = normalizeName(name);
  if (!n) return { ok: false, message: t("err_invalid") };
  const key = nameKeyOf(n);
  const existing = await db.nfmAuditor.findFirst({ where: { nameKey: key } });
  if (existing) return { ok: false, message: t("err_auditor_duplicate") };
  await db.nfmAuditor.create({ data: { name: n, nameKey: key, active: true, source: "manual", clerkUserId: null } });
  try {
    await db.auditLog.create({ data: { action: "AUDITOR_ADDED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: n } });
  } catch (e) {
    console.error("audit log failed:", e);
  }
  revalidatePath("/admin/auditors");
  return { ok: true, message: t("users_saved") };
}

export async function addManyManualAuditorsAction(text: string): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  const lines = text.split(/\r?\n/).map((l) => normalizeName(l)).filter(Boolean);
  let added = 0;
  for (const n of lines) {
    const key = nameKeyOf(n);
    const existing = await db.nfmAuditor.findFirst({ where: { nameKey: key } });
    if (existing) continue;
    await db.nfmAuditor.create({ data: { name: n, nameKey: key, active: true, source: "manual", clerkUserId: null } });
    added++;
  }
  try {
    await db.auditLog.create({ data: { action: "AUDITOR_ADDED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: `added ${added}` } });
  } catch (e) {
    console.error("audit log failed:", e);
  }
  revalidatePath("/admin/auditors");
  return { ok: true, message: t("users_saved") };
}

export async function setAuditorActiveAction(id: number, active: boolean): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  const auditor = await db.nfmAuditor.findUnique({ where: { id } });
  if (!auditor) return { ok: false, message: t("err_not_found") };
  await db.nfmAuditor.update({ where: { id }, data: { active } });
  try {
    await db.auditLog.create({ data: { action: "AUDITOR_ACTIVE_CHANGED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: `${auditor.name}:${active}` } });
  } catch (e) {
    console.error("audit log failed:", e);
  }
  revalidatePath("/admin/auditors");
  revalidatePath("/dashboard");
  return { ok: true, message: t("users_saved") };
}

export async function renameAuditorAction(id: number, newNameRaw: string, updateRecords: boolean): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  const auditor = await db.nfmAuditor.findUnique({ where: { id } });
  if (!auditor) return { ok: false, message: t("err_not_found") };
  const newName = normalizeName(newNameRaw);
  if (!newName) return { ok: false, message: t("err_invalid") };
  const newKey = nameKeyOf(newName);
  if (newKey !== auditor.nameKey) {
    const conflict = await db.nfmAuditor.findFirst({ where: { nameKey: newKey, NOT: { id } } });
    if (conflict) return { ok: false, message: t("err_auditor_duplicate") };
  }
  await db.nfmAuditor.update({ where: { id }, data: { name: newName, nameKey: newKey } });
  let count = 0;
  if (updateRecords && newKey !== auditor.nameKey) {
    const wos = await db.workOrder.findMany({ where: { nfmAuditor: { not: null } }, select: { id: true, nfmAuditor: true } });
    for (const wo of wos) {
      const tokens = splitAuditors(wo.nfmAuditor);
      const keys = tokens.map((tkn) => nameKeyOf(tkn));
      if (!keys.includes(auditor.nameKey)) continue;
      const newTokens = tokens.map((tkn) => (nameKeyOf(tkn) === auditor.nameKey ? newName : tkn));
      const newJoined = joinAuditors(newTokens);
      if (newJoined !== (wo.nfmAuditor ?? "")) {
        await db.workOrder.update({ where: { id: wo.id }, data: { nfmAuditor: newJoined || null } });
        count++;
      }
    }
  }
  try {
    await db.auditLog.create({ data: { action: "AUDITOR_RENAMED", userId: authz.viewer.id, userName: authz.viewer.name, oldValue: auditor.name, newValue: `${newName}${count ? ` (${count} records)` : ""}` } });
  } catch (e) {
    console.error("audit log failed:", e);
  }
  revalidatePath("/admin/auditors");
  revalidatePath("/dashboard");
  return { ok: true, message: t("users_saved") };
}

export async function deleteAuditorAction(id: number): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  const auditor = await db.nfmAuditor.findUnique({ where: { id } });
  if (!auditor) return { ok: false, message: t("err_not_found") };
  // check usage
  const wos = await db.workOrder.findMany({ where: { nfmAuditor: { not: null } }, select: { nfmAuditor: true } });
  const used = wos.some((wo) => splitAuditors(wo.nfmAuditor).some((tkn) => nameKeyOf(tkn) === auditor.nameKey));
  if (used) return { ok: false, message: t("err_auditor_in_use") };
  await db.nfmAuditor.delete({ where: { id } });
  try {
    await db.auditLog.create({ data: { action: "AUDITOR_DELETED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: auditor.name } });
  } catch (e) {
    console.error("audit log failed:", e);
  }
  revalidatePath("/admin/auditors");
  return { ok: true, message: t("users_saved") };
}
