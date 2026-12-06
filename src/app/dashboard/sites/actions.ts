"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { FinalStatus, PackageStatus } from "@prisma/client";
import { db, withDbRetry } from "@/lib/db";
import { canAccessRegion, canEditRecords, getViewerOrNull, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { STATUS_COLOR } from "@/lib/labels";
import { splitAuditors, joinAuditors } from "@/lib/auditors";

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
  const scopeByClerk = new Map<string, { nfmRegion: string; subRegion: string | null }[]>();
  for (const sc of allScopes) {
    const arr = scopeByClerk.get(sc.clerkUserId) ?? [];
    arr.push({ nfmRegion: sc.nfmRegion, subRegion: sc.subRegion });
    scopeByClerk.set(sc.clerkUserId, arr);
  }
  const currentAuditors = splitAuditors(wo.nfmAuditor);
  const currentKeys = new Set(currentAuditors.map((n) => n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim()));

  const allowedNames = new Set<string>();
  for (const a of allAuditors) {
    if (a.source === "manual") {
      allowedNames.add(a.name);
      continue;
    }
    if (!a.clerkUserId) {
      allowedNames.add(a.name);
      continue;
    }
    const scopes = scopeByClerk.get(a.clerkUserId) ?? [];
    if (scopes.length === 0) continue;
    const okScope = scopes.some((sc) => {
      if (sc.nfmRegion !== wo.nfmRegion) return false;
      if (sc.subRegion && sc.subRegion !== wo.subRegion) return false;
      return true;
    });
    if (okScope) allowedNames.add(a.name);
  }
  // Allow current/legacy names too
  for (const cn of currentAuditors) allowedNames.add(cn);

  const allowedKeys = new Set([...allowedNames].map((n) => n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim()));
  for (const name of submittedAuditors) {
    const k = name.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
    if (!allowedKeys.has(k)) return { ok: false, message: t("err_auditor_unknown") };
  }
  // canonicalize to stored spellings (prefer allowedNames spellings)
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
          create: { code, nfmRegion, subRegion, priority: s("priority") || null, siteClass: s("class") || null, powerType: power || null, hasGenerator: /generator/i.test(power) },
        }),
        db.workOrder.create({
          data: { key, kind: "PM", fiscalYear: fy, siteCode: code, nfmRegion, subRegion, plannedMonth: month, finalStatus: status in STATUS_COLOR ? (status as FinalStatus) : null },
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
