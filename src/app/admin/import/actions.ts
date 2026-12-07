"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db, withDbRetry } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { parsePmWorkbook, type RowError, type RowWarning } from "@/lib/import/pm-sheet";
import { upserts } from "@/lib/import/upsert";

export interface ImportState {
  status: "idle" | "checked" | "imported" | "error";
  message?: string;
  rows?: number;
  sites?: number;
  withoutStatus?: number;
  errors?: RowError[];
  warnings?: RowWarning[];
}

const CHUNK = 100;

export async function importPm(_: ImportState, fd: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const { t } = await getT();
  const file = fd.get("file");
  const fy = String(fd.get("fy") ?? "").trim().toUpperCase();
  const dryRun = fd.get("intent") !== "import";

  if (!/^FY\d{2}-\d{2}$/.test(fy)) return { status: "error", message: t("imp_err_fy") };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: t("imp_err_nofile") };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { status: "error", message: t("imp_err_ext") };

  let parsed;
  try {
    const activeAuditors = await db.nfmAuditor.findMany({ where: { active: true }, select: { name: true, nameKey: true } });
    parsed = await parsePmWorkbook(Buffer.from(await file.arrayBuffer()), fy, activeAuditors);
  } catch {
    return { status: "error", message: t("imp_err_read") };
  }
  const { rows, errors, warnings, present } = parsed;
  if (!rows.length) return { status: "error", message: t("imp_err_norows"), errors, warnings };

  const summary = {
    rows: rows.length,
    sites: new Set(rows.map((r) => r.code)).size,
    withoutStatus: rows.filter((r) => !r.finalStatus).length,
    errors,
    warnings,
  };
  if (dryRun) return { status: "checked", message: t("imp_ok_check"), ...summary };

  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const keys = chunk.map((r) => `PM:${r.code}:${fy}`);
    const before = new Map(
      (await db.workOrder.findMany({ where: { key: { in: keys } }, select: { key: true, finalStatus: true, packageStatus: true } })).map((w) => [w.key, w]),
    );
    await withDbRetry(() => db.$transaction(chunk.flatMap((r) => upserts(r, fy, present))));

    try {
      const ids = new Map((await db.workOrder.findMany({ where: { key: { in: keys } }, select: { id: true, key: true } })).map((w) => [w.key, w.id]));
      const logs: Prisma.AuditLogCreateManyInput[] = [];
      for (const r of chunk) {
        const key = `PM:${r.code}:${fy}`;
        const old = before.get(key);
        for (const f of ["finalStatus", "packageStatus"] as const) {
          const o = old?.[f] ?? null;
          const n = r[f];
          if (o !== n && (old || n !== null))
            logs.push({ action: "IMPORT_CHANGE", siteCode: r.code, workOrderId: ids.get(key) ?? null, field: f, oldValue: o, newValue: n, userId: admin.id, userName: admin.name });
        }
      }
      if (logs.length) await db.auditLog.createMany({ data: logs });
    } catch (e) {
      console.error("import audit log failed (data was imported):", e);
    }
  }
  await db.importLog.create({ data: { fiscalYear: fy, fileName: file.name, rowsOk: rows.length, rowsError: errors.length, createdBy: admin.id } });
  revalidatePath("/dashboard", "layout");
  return { status: "imported", message: t("imp_done", { n: rows.length }), ...summary };
}

