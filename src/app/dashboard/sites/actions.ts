"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { FinalStatus, PackageStatus } from "@prisma/client";
import { db, withDbRetry } from "@/lib/db";
import { canAccessRegion, canEdit, getViewerOrNull, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { STATUS_COLOR } from "@/lib/labels";

export type Result = { ok: true } | { ok: false; message: string };

/** Inline edit of Final Status / Package Status from the sites table. */
export async function updateWorkOrder(id: number, field: "finalStatus" | "packageStatus", value: string): Promise<Result> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEdit(v)) return { ok: false, message: t("err_forbidden") };

  const valid = field === "finalStatus" ? value === "" || value in STATUS_COLOR : value === "" || value === "OK" || value === "NOK";
  if (!valid) return { ok: false, message: t("err_invalid") };

  // scope check: a supervisor can only touch records inside their regions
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

export async function createSite(_: NewSiteState, fd: FormData): Promise<NewSiteState> {
  const { t } = await getT();
  const v = await getViewerOrNull();
  if (!v || !canEdit(v)) return { message: t("err_forbidden") };

  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const code = s("code").toUpperCase();
  const fy = s("fy").toUpperCase();
  if (!code) return { message: t("err_code_required") };
  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { message: t("err_fy_format") };

  // if the site already exists, its region is the source of truth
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
