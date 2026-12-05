import Link from "next/link";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import { sitesWhere, type SitesParams } from "@/lib/sites-query";
import Filters from "@/components/Filters";
import EditableCell from "@/components/EditableCell";

const PAGE = 50;

export default async function Sites({ searchParams }: { searchParams: Promise<SitesParams & { page?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const { t } = await getT();
  const scope = await workOrderScope(viewer);
  const editor = canEditRecords(viewer);
  const years = await db.workOrder.groupBy({ by: ["fiscalYear"], where: { kind: "PM", AND: [scope] }, orderBy: { fiscalYear: "desc" } });
  const fy = sp.fy ?? years[0]?.fiscalYear ?? "";
  const where = sitesWhere({ ...sp, fy }, scope);

  const [rows, total, regions] = await Promise.all([
    db.workOrder.findMany({ where, orderBy: { siteCode: "asc" }, skip: 0, take: PAGE, include: { site: true } }),
    db.workOrder.count({ where }),
    db.workOrder.groupBy({ by: ["nfmRegion"], where: { kind: "PM", fiscalYear: fy, AND: [scope] }, orderBy: { nfmRegion: "asc" } }),
  ]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rowsFinal =
    page === 1
      ? rows
      : await db.workOrder.findMany({
          where,
          orderBy: { siteCode: "asc" },
          skip: (page - 1) * PAGE,
          take: PAGE,
          include: { site: true },
        });
  const qs = (extra: Record<string, string> = {}) =>
    new URLSearchParams({ fy, ...(sp.q && { q: sp.q }), ...(sp.region && { region: sp.region }), ...(sp.status && { status: sp.status }), ...extra }).toString();
  const btnPrimary = "btn btn-primary";
  const btnSecondary = "btn btn-secondary";
  const btnGhost = "btn btn-ghost";
  const th = "px-3 py-2.5 text-start font-semibold";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-extrabold">{t("sites_title")}</h1>
          {years.map((y) => (
            <Link key={y.fiscalYear} href={`/dashboard/sites?fy=${y.fiscalYear}`}
              className={`rounded-sm px-3 py-1 text-sm font-semibold ${y.fiscalYear === fy ? "bg-acc text-white" : "border border-line bg-card text-acc"}`}>{y.fiscalYear}</Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {editor && <Link href="/dashboard/sites/new" className={btnPrimary}>+ {t("btn_add_site")}</Link>}
          <a href={`/api/export?${qs()}`} className={btnSecondary}>{t("btn_export")}</a>
          {viewer.role === "admin" && <a href={`/api/template?fy=${fy}`} className={btnGhost}>{t("btn_template")}</a>}
        </div>
      </div>

      <Filters regions={regions.map((r) => r.nfmRegion)} />

      <div className="overflow-x-auto rounded-lg border border-line bg-card shadow-sm">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-bg/60 text-mut">
            <tr>
              {(["col_code", "col_region", "col_sub", "col_priority", "col_power", "col_planned", "col_l1", "col_pmqi", "col_pkg", "col_status", "col_review"] as const).map((k) => <th key={k} className={th}>{t(k)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rowsFinal.map((r) => {
              const hasNote = Boolean(r.pkgIssueDetails || r.nfmSnag);
              return (
                <tr key={r.id} className="border-t border-line hover:bg-bg/40">
                  <td className="px-3 py-2 font-bold"><Link href={`/dashboard/history?code=${encodeURIComponent(r.siteCode)}`} className="text-acc hover:underline">{r.siteCode}</Link></td>
                  <td className="px-3 py-2">{r.nfmRegion}</td>
                  <td className="px-3 py-2">{r.subRegion}</td>
                  <td className="px-3 py-2">{r.site.priority ?? "—"}</td>
                  <td className="px-3 py-2">{r.site.powerType ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.plannedMonth ? r.plannedMonth.toISOString().slice(0, 7) : "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(r.l1VisitDate)}</td>
                  <td className="px-3 py-2 tabular-nums">{r.pmQi != null ? `${r.pmQi}%` : "—"}</td>
                  <td className="px-3 py-2"><EditableCell id={r.id} field="packageStatus" value={r.packageStatus} canEdit={editor} /></td>
                  <td className="px-3 py-2"><EditableCell id={r.id} field="finalStatus" value={r.finalStatus} canEdit={editor} /></td>
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/sites/${r.id}`} className="text-acc hover:underline">{t("col_review")}</Link>
                    {hasNote && <span className="ms-1 text-xs text-plan" title="Notes">●</span>}
                  </td>
                </tr>
              );
            })}
            {!rowsFinal.length && <tr><td colSpan={11} className="px-3 py-8 text-center text-mut">{t("no_results")}</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-mut">
        <span>{t("showing", { n: total, p: page, pages })}</span>
        <span className="flex gap-4 font-semibold text-acc">
          {page > 1 && <Link href={`/dashboard/sites?${qs({ page: String(page - 1) })}`}>{t("prev")}</Link>}
          {page < pages && <Link href={`/dashboard/sites?${qs({ page: String(page + 1) })}`}>{t("next")}</Link>}
        </span>
      </div>
    </div>
  );
}
