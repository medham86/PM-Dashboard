"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { FinalStatus, PackageStatus, VisitMode } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { db, withDbRetry } from "@/lib/db";
import { canAccessRegion, canEditRecords, getViewerOrNull, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { STATUS_COLOR } from "@/lib/labels";
import { splitAuditors, joinAuditors, computeAllowed } from "@/lib/auditors";

export type Result = { ok: true } | { ok: false; message: string };

function trunc(s: string | null | undefined) {
  if (s == null || s === "") return null;
  return s.length > 2000 ? s.slice(0, 2000) : s;
}

/** Inline edit of Final Status / Package Status from the sites table. */
export async function updateWorkOrder(id: number, field: "finalStatus" | "packageStatus", value: string): Promise<Result> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEditRecords(v)) return { ok: false, message: t("err_forbidden") };

  const valid = field === "finalStatus" ? value === "" || value in STATUS_COLOR : value === "" || value === "OK" || value === "NOK";
  if (!valid) return { ok: false, message: t("err_invalid") };

  const wo = await db.workOrder.findFirst({ where: { id, AND: [await workOrderScope(v)] } });
  if (!wo) return { ok: false, message: t("err_not_found") };

  const next = value === "" ? null : value;
  const old = wo[field];
  if (old === next) return { ok: true };

  try {
    await withDbRetry(() =>
      db.$transaction([
        db.workOrder.update({
          where: { id },
          data: field === "finalStatus" ? { finalStatus: next as FinalStatus | null } : { packageStatus: next as PackageStatus | null },
        }),
        db.auditLog.create({
          data: { action: "STATUS_CHANGE", siteCode: wo.siteCode, workOrderId: id, field, oldValue: old, newValue: next, userId: v.id, userName: v.name },
        }),
      ])
    );
  } catch (e) {
    console.error("updateWorkOrder failed:", e);
    return { ok: false, message: t("save_failed") };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export interface NewSiteState { message?: string }

export async function updateReview(id: number, fd: FormData): Promise<Result> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEditRecords(v)) return { ok: false, message: t("err_forbidden") };
  const wo = await db.workOrder.findFirst({ where: { id, AND: [await workOrderScope(v)] }, include: { site: true } });
  if (!wo) return { ok: false, message: t("err_not_found") };
  if (!(await canAccessRegion(v, wo.nfmRegion, wo.subRegion))) return { ok: false, message: t("err_scope") };

  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const finalRaw = s("finalStatus");
  const pkgRaw = s("packageStatus");
  const finalStatus = finalRaw === "" ? null : (finalRaw in STATUS_COLOR ? (finalRaw as FinalStatus) : null);
  if (finalRaw && !finalStatus) return { ok: false, message: t("err_invalid") };
  const packageStatus = pkgRaw === "" ? null : pkgRaw === "OK" ? ("OK" as PackageStatus) : pkgRaw === "NOK" ? ("NOK" as PackageStatus) : null;
  if (pkgRaw && !packageStatus) return { ok: false, message: t("err_invalid") };
  const qiRaw = s("pmQi");
  let pmQi: number | null = null;
  if (qiRaw) {
    const n = Number(qiRaw);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, message: t("err_invalid") };
    pmQi = n;
  }
  // Validate auditors
  const auditorRaw = s("nfmAuditor");
  const submittedAuditors = splitAuditors(auditorRaw);
  const allAuditors = await db.nfmAuditor.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const allScopes = await db.userScope.findMany({ select: { clerkUserId: true, nfmRegion: true, subRegion: true } });
  const currentAuditors = splitAuditors(wo.nfmAuditor);
  const allowedNames = computeAllowed({
    auditors: allAuditors.map((a) => ({ id: a.id, name: a.name, nameKey: a.nameKey, active: a.active, source: a.source as "account" | "manual", clerkUserId: a.clerkUserId })),
    scopes: allScopes,
    record: { nfmRegion: wo.nfmRegion, subRegion: wo.subRegion },
    currentNames: currentAuditors,
    showAll: false,
  });
  const allowedKeys = new Set(allowedNames.map((n) => n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim()));
  for (const name of submittedAuditors) {
    const k = name.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
    if (!allowedKeys.has(k)) return { ok: false, message: t("err_auditor_unknown") };
  }
  const nameByKey = new Map<string, string>();
  for (const n of allowedNames) nameByKey.set(n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim(), n);
  const canonicalAuditors = submittedAuditors.map((n) => {
    const k = n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
    return nameByKey.get(k) ?? n;
  });
  const nfmAuditor = joinAuditors(canonicalAuditors) || null;
  const pkgIssueDetails = s("pkgIssueDetails").slice(0, 5000) || null;
  const nfmSnag = s("nfmSnag").slice(0, 5000) || null;

  try {
    const logs: { field: string; oldValue: string | null; newValue: string | null }[] = [];
    if (wo.finalStatus !== finalStatus) logs.push({ field: "finalStatus", oldValue: wo.finalStatus, newValue: finalStatus });
    if (wo.packageStatus !== packageStatus) logs.push({ field: "packageStatus", oldValue: wo.packageStatus, newValue: packageStatus });
    if (wo.pmQi !== pmQi) logs.push({ field: "pmQi", oldValue: wo.pmQi != null ? String(wo.pmQi) : null, newValue: pmQi != null ? String(pmQi) : null });
    if ((wo.nfmAuditor ?? null) !== nfmAuditor) logs.push({ field: "nfmAuditor", oldValue: wo.nfmAuditor, newValue: nfmAuditor });
    if ((wo.pkgIssueDetails ?? null) !== pkgIssueDetails) logs.push({ field: "pkgIssueDetails", oldValue: wo.pkgIssueDetails, newValue: pkgIssueDetails });
    if ((wo.nfmSnag ?? null) !== nfmSnag) logs.push({ field: "nfmSnag", oldValue: wo.nfmSnag, newValue: nfmSnag });

    await withDbRetry(() =>
      db.$transaction([
        db.workOrder.update({ where: { id }, data: { finalStatus, packageStatus, pmQi, nfmAuditor, pkgIssueDetails, nfmSnag } }),
        ...(logs.length
          ? [
              db.auditLog.createMany({
                data: logs.map((l) => ({
                  action: "REVIEW_EDIT",
                  siteCode: wo.siteCode,
                  workOrderId: id,
                  field: l.field,
                  oldValue: trunc(l.oldValue),
                  newValue: trunc(l.newValue),
                  userId: v.id,
                  userName: v.name,
                })),
              }),
            ]
          : []),
      ])
    );
  } catch (e) {
    console.error("updateReview failed:", e);
    return { ok: false, message: t("save_failed") };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/dashboard/sites/${id}`);
  return { ok: true };
}

export async function createSite(_: NewSiteState, fd: FormData): Promise<NewSiteState> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEditRecords(v)) return { message: t("err_forbidden") };

  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const code = s("code").toUpperCase();
  const fy = s("fy").toUpperCase();
  if (!code) return { message: t("err_code_required") };
  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { message: t("err_fy_format") };

  const existing = await db.site.findUnique({ where: { code } });
  const nfmRegion = existing?.nfmRegion ?? s("region");
  const subRegion = existing?.subRegion ?? s("sub");
  if (!nfmRegion || !subRegion) return { message: t("err_region_required") };
  if (!(await canAccessRegion(v, nfmRegion, subRegion))) return { message: t("err_scope") };

  const key = `PM:${code}:${fy}`;
  if (await db.workOrder.findUnique({ where: { key } })) return { message: t("err_exists", { code, fy }) };

  const power = s("power");
  const status = s("status");
  const month = /^\d{4}-\d{2}$/.test(s("planned")) ? new Date(`${s("planned")}-01T00:00:00Z`) : null;

  try {
    await withDbRetry(() =>
      db.$transaction([
        db.site.upsert({
          where: { code }, update: {},
          create: { code, nfmRegion: nfmRegion, subRegion: subRegion, priority: s("priority") || null, siteClass: s("class") || null, powerType: power || null, hasGenerator: /generator/i.test(power) },
        }),
        db.workOrder.create({
          data: { key, kind: "PM", fiscalYear: fy, siteCode: code, nfmRegion: nfmRegion, subRegion: subRegion, plannedMonth: month, finalStatus: status in STATUS_COLOR ? (status as FinalStatus) : null },
        }),
        db.auditLog.create({ data: { action: "SITE_CREATED", siteCode: code, newValue: fy, userId: v.id, userName: v.name } }),
      ])
    );
  } catch (e) {
    console.error("createSite failed:", e);
    return { message: t("save_failed") };
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/sites?fy=${fy}&q=${encodeURIComponent(code)}`);
}

// ── Details editing (manual overrides) ───────────────────────────────────────
function parseDateOrNull(s: string): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 2000 || y > 2100) return null;
  return d;
}
function parsePlannedMonthOrNull(s: string): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(`${s}-01T00:00:00Z`);
  if (isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 2000 || y > 2100) return null;
  return d;
}
function addManual(list: string[], field: string): string[] {
  if (list.includes(field)) return list;
  return [...list, field];
}
function removeManual(list: string[], field: string): string[] {
  return list.filter((x) => x !== field);
}

export type UpdateDetailsResult = { ok: true; message?: string; warnings?: string[] } | { ok: false; message: string };

export async function updateSiteDetails(workOrderId: number, fd: FormData): Promise<UpdateDetailsResult> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEditRecords(v)) return { ok: false, message: t("err_forbidden") };
  const wo = await db.workOrder.findFirst({
    where: { id: workOrderId, AND: [await workOrderScope(v)] },
    include: { site: true },
  });
  if (!wo) return { ok: false, message: t("err_not_found") };

  // concurrency tokens
  const siteUpdatedAt = String(fd.get("siteUpdatedAt") ?? "");
  const woUpdatedAt = String(fd.get("woUpdatedAt") ?? "");
  const siteTs = new Date(siteUpdatedAt);
  const woTs = new Date(woUpdatedAt);
  if (isNaN(siteTs.getTime()) || isNaN(woTs.getTime())) return { ok: false, message: t("err_invalid") };
  if (wo.site.updatedAt.getTime() !== siteTs.getTime() || wo.updatedAt.getTime() !== woTs.getTime()) {
    return { ok: false, message: t("err_conflict") };
  }

  const s = (k: string) => String(fd.get(k) ?? "").trim();
  // read inputs
  const regionIn = s("region");
  const subIn = s("subRegion");
  const priorityIn = s("priority");
  const siteClassIn = s("siteClass");
  const powerIn = s("powerType");
  const plannedMonthIn = s("plannedMonth");
  const prevPmIn = s("prevPmDate");
  const currentPmIn = s("currentPmDate");
  const l1DateIn = s("l1VisitDate");
  const l1ModeIn = s("l1VisitMode");
  const vfDateIn = s("vfVisitDate");
  const vfModeIn = s("vfVisitMode");
  const pkgDateIn = s("packageDate");
  const pkgWeekIn = s("packageWeek");

  // validate
  if (!regionIn || !subIn) return { ok: false, message: t("err_region_required") };
  if (regionIn.length > 80 || subIn.length > 80) return { ok: false, message: t("err_invalid") };
  const priorityVal = priorityIn === "" ? null : priorityIn;
  if (priorityVal && !["P1", "P2", "P3", "P4"].includes(priorityVal)) return { ok: false, message: t("err_invalid") };
  const siteClassVal = siteClassIn === "" ? null : siteClassIn;
  if (siteClassVal && !["HC", "LC", "HUB"].includes(siteClassVal)) return { ok: false, message: t("err_invalid") };
  if (powerIn.length > 80) return { ok: false, message: t("err_invalid") };
  const powerVal = powerIn === "" ? null : powerIn;

  const plannedMonth = parsePlannedMonthOrNull(plannedMonthIn);
  if (plannedMonthIn && !plannedMonth) return { ok: false, message: t("err_invalid") };
  const prevPmDate = parseDateOrNull(prevPmIn);
  if (prevPmIn && !prevPmDate) return { ok: false, message: t("err_invalid") };
  const currentPmDate = parseDateOrNull(currentPmIn);
  if (currentPmIn && !currentPmDate) return { ok: false, message: t("err_invalid") };
  let l1VisitDate = parseDateOrNull(l1DateIn);
  if (l1DateIn && !l1VisitDate) return { ok: false, message: t("err_invalid") };
  const l1VisitMode = l1ModeIn === "SITE" ? "SITE" : l1ModeIn === "OFFICE_AUDIT" ? "OFFICE_AUDIT" : null;
  if (l1ModeIn && l1ModeIn !== "SITE" && l1ModeIn !== "OFFICE_AUDIT" && l1ModeIn !== "") return { ok: false, message: t("err_invalid") };
  if (l1VisitMode === "OFFICE_AUDIT") l1VisitDate = null;
  let vfVisitDate = parseDateOrNull(vfDateIn);
  if (vfDateIn && !vfVisitDate) return { ok: false, message: t("err_invalid") };
  const vfVisitMode = vfModeIn === "SITE" ? "SITE" : vfModeIn === "OFFICE_AUDIT" ? "OFFICE_AUDIT" : null;
  if (vfModeIn && vfModeIn !== "SITE" && vfModeIn !== "OFFICE_AUDIT" && vfModeIn !== "") return { ok: false, message: t("err_invalid") };
  if (vfVisitMode === "OFFICE_AUDIT") vfVisitDate = null;
  const packageDate = parseDateOrNull(pkgDateIn);
  if (pkgDateIn && !packageDate) return { ok: false, message: t("err_invalid") };
  let packageWeek: number | null = null;
  if (pkgWeekIn) {
    const wn = Number(pkgWeekIn);
    if (!Number.isInteger(wn) || wn < 1 || wn > 53) return { ok: false, message: t("err_invalid") };
    packageWeek = wn;
  }

  // scope checks for region change
  const oldRegion = wo.site.nfmRegion;
  const oldSub = wo.site.subRegion;
  const regionChanged = regionIn !== oldRegion || subIn !== oldSub;
  if (!(await canAccessRegion(v, oldRegion, oldSub))) return { ok: false, message: t("err_scope") };
  if (regionChanged) {
    if (!(await canAccessRegion(v, regionIn, subIn))) return { ok: false, message: t("err_scope") };
    // non-admin cannot create new region/sub/power? spec: "only admin may type brand-new region/sub-region/power; others choose existing"
    if (v.role !== "admin") {
      const exists = await db.site.findFirst({ where: { nfmRegion: regionIn, subRegion: subIn } });
      if (!exists) return { ok: false, message: t("err_scope") };
    }
  }
  if (v.role !== "admin" && powerVal && powerVal !== (wo.site.powerType ?? "")) {
    const powerExists = await db.site.findFirst({ where: { powerType: powerVal } });
    if (!powerExists) return { ok: false, message: t("err_scope") };
  }

  // compute changes
  const siteUpdates: any = {};
  const woUpdates: any = {};
  let siteManual = [...(wo.site.manualFields ?? [])];
  let woManual = [...(wo.manualFields ?? [])];
  const auditRows: { action: string; field: string; oldValue: string | null; newValue: string | null }[] = [];

  const markSite = (field: string, oldV: any, newV: any) => {
    if (oldV !== newV) {
      siteUpdates[field === "powerType" ? "powerType" : field === "siteClass" ? "siteClass" : field === "priority" ? "priority" : field] = newV;
      siteManual = addManual(siteManual, field);
      auditRows.push({ action: "SITE_EDIT", field, oldValue: oldV == null ? "" : String(oldV), newValue: newV == null ? "" : String(newV) });
    }
  };
  const markWo = (field: string, oldV: any, newV: any, dbField: string) => {
    if ((oldV ?? null) !== (newV ?? null)) {
      woUpdates[dbField] = newV ?? null;
      woManual = addManual(woManual, field);
      auditRows.push({ action: "CYCLE_EDIT", field, oldValue: oldV == null ? "" : String(oldV), newValue: newV == null ? "" : String(newV) });
    }
  };

  // site fields
  markSite("priority", wo.site.priority ?? "", priorityVal ?? "");
  markSite("siteClass", wo.site.siteClass ?? "", siteClassVal ?? "");
  markSite("powerType", wo.site.powerType ?? "", powerVal ?? "");
  // region/sub
  if (regionChanged) {
    if (oldRegion !== regionIn) { siteUpdates.nfmRegion = regionIn; siteManual = addManual(siteManual, "region"); auditRows.push({ action: "SITE_EDIT", field: "region", oldValue: oldRegion, newValue: regionIn }); }
    if (oldSub !== subIn) { siteUpdates.subRegion = subIn; siteManual = addManual(siteManual, "subRegion"); auditRows.push({ action: "SITE_EDIT", field: "subRegion", oldValue: oldSub, newValue: subIn }); }
  }
  // if power changed recompute hasGenerator
  if (siteUpdates.powerType !== undefined || (powerVal !== (wo.site.powerType ?? null))) {
    const newPower = siteUpdates.powerType !== undefined ? (siteUpdates.powerType as string | null) : (wo.site.powerType ?? null);
    siteUpdates.hasGenerator = newPower ? /generator/i.test(newPower) : false;
  }

  // cycle fields (selected WO)
  markWo("plannedMonth", wo.plannedMonth ? wo.plannedMonth.toISOString().slice(0, 10) : "", plannedMonth ? plannedMonth.toISOString().slice(0, 10) : "", "plannedMonth");
  markWo("prevPmDate", wo.prevPmDate ? wo.prevPmDate.toISOString().slice(0, 10) : "", prevPmDate ? prevPmDate.toISOString().slice(0, 10) : "", "prevPmDate");
  markWo("currentPmDate", wo.currentPmDate ? wo.currentPmDate.toISOString().slice(0, 10) : "", currentPmDate ? currentPmDate.toISOString().slice(0, 10) : "", "currentPmDate");
  markWo("l1VisitDate", wo.l1VisitDate ? wo.l1VisitDate.toISOString().slice(0, 10) : "", l1VisitDate ? l1VisitDate.toISOString().slice(0, 10) : "", "l1VisitDate");
  markWo("l1VisitMode", wo.l1VisitMode ?? "", l1VisitMode ?? "", "l1VisitMode");
  markWo("vfVisitDate", wo.vfVisitDate ? wo.vfVisitDate.toISOString().slice(0, 10) : "", vfVisitDate ? vfVisitDate.toISOString().slice(0, 10) : "", "vfVisitDate");
  markWo("vfVisitMode", wo.vfVisitMode ?? "", vfVisitMode ?? "", "vfVisitMode");
  markWo("packageDate", wo.packageDate ? wo.packageDate.toISOString().slice(0, 10) : "", packageDate ? packageDate.toISOString().slice(0, 10) : "", "packageDate");
  markWo("packageWeek", wo.packageWeek != null ? String(wo.packageWeek) : "", packageWeek != null ? String(packageWeek) : "", "packageWeek");

  if (Object.keys(siteUpdates).length === 0 && Object.keys(woUpdates).length === 0) {
    return { ok: true, message: t("no_changes") };
  }

  // warnings
  const warnings: string[] = [];
  const nextPrevPm = prevPmDate ?? wo.prevPmDate ?? null;
  const nextL1 = l1VisitDate ?? wo.l1VisitDate ?? null;
  if (nextPrevPm && nextL1 && nextL1.getTime() < nextPrevPm.getTime()) warnings.push(t("warn_l1_before_prev"));
  const nextPkg = packageDate ?? wo.packageDate ?? null;
  if (nextPkg && nextL1 && nextPkg.getTime() < nextL1.getTime()) warnings.push(t("warn_pkg_before_l1"));
  const nextPlanned = plannedMonth ?? wo.plannedMonth ?? null;
  if (nextPlanned) {
    const now = new Date();
    const diffMonths = (nextPlanned.getUTCFullYear() - now.getUTCFullYear()) * 12 + (nextPlanned.getUTCMonth() - now.getUTCMonth());
    if (diffMonths > 24) warnings.push(t("warn_planned_far"));
  }

  try {
    await withDbRetry(() =>
      db.$transaction(async (tx) => {
        // re-check concurrency inside tx
        const siteRow = await tx.site.findUnique({ where: { code: wo.siteCode } });
        const woRow = await tx.workOrder.findUnique({ where: { id: workOrderId } });
        if (!siteRow || !woRow) throw new Error("NOT_FOUND");
        if (siteRow.updatedAt.getTime() !== siteTs.getTime() || woRow.updatedAt.getTime() !== woTs.getTime()) {
          throw new Error("CONFLICT");
        }
        // update site if needed
        if (Object.keys(siteUpdates).length > 0) {
          siteUpdates.manualFields = Array.from(new Set(siteManual));
          await tx.site.update({ where: { code: wo.siteCode }, data: siteUpdates });
          if (regionChanged) {
            // update all WOs for this site to keep nfmRegion/subRegion in sync
            await tx.workOrder.updateMany({ where: { siteCode: wo.siteCode }, data: { nfmRegion: regionIn, subRegion: subIn } });
          }
        }
        // update selected WO
        if (Object.keys(woUpdates).length > 0 || regionChanged) {
          woUpdates.manualFields = Array.from(new Set(woManual));
          await tx.workOrder.update({ where: { id: workOrderId }, data: woUpdates });
        } else if (Object.keys(siteUpdates).length > 0) {
          // still may need to bump wo manualFields? no, only if wo changed; but if only site changed, no wo manualFields change
        }
        // audit logs
        if (auditRows.length > 0) {
          await tx.auditLog.createMany({
            data: auditRows.map((a) => ({
              action: a.action,
              siteCode: wo.siteCode,
              workOrderId,
              field: a.field,
              oldValue: trunc(a.oldValue),
              newValue: trunc(a.newValue),
              userId: v.id,
              userName: v.name,
            })),
          });
        }
      })
    );
  } catch (e: any) {
    if (e?.message === "CONFLICT") return { ok: false, message: t("err_conflict") };
    if (e?.message === "NOT_FOUND") return { ok: false, message: t("err_not_found") };
    console.error("updateSiteDetails failed:", e);
    return { ok: false, message: t("save_failed") };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/dashboard/sites/${workOrderId}`);
  revalidatePath(`/dashboard/sites/${wo.siteCode}`);
  return { ok: true, warnings };
}

export async function releaseOverride(workOrderId: number, scope: "site" | "cycle", field: string): Promise<UpdateDetailsResult> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEditRecords(v)) return { ok: false, message: t("err_forbidden") };
  const wo = await db.workOrder.findFirst({ where: { id: workOrderId, AND: [await workOrderScope(v)] }, include: { site: true } });
  if (!wo) return { ok: false, message: t("err_not_found") };
  try {
    await withDbRetry(() =>
      db.$transaction(async (tx) => {
        if (scope === "site") {
          const next = removeManual(wo.site.manualFields ?? [], field);
          await tx.site.update({ where: { code: wo.siteCode }, data: { manualFields: next } });
        } else {
          const next = removeManual(wo.manualFields ?? [], field);
          await tx.workOrder.update({ where: { id: workOrderId }, data: { manualFields: next } });
        }
        await tx.auditLog.create({
          data: { action: "OVERRIDE_RELEASED", siteCode: wo.siteCode, workOrderId, field, oldValue: "manual", newValue: "released", userId: v.id, userName: v.name },
        });
      })
    );
  } catch (e) {
    console.error("releaseOverride failed:", e);
    return { ok: false, message: t("save_failed") };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/dashboard/sites/${workOrderId}`);
  return { ok: true, message: t("release_done") };
}
