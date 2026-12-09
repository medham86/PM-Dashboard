import Link from "next/link";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import {
  sitesWhere,
  type SitesParams,
  getSortKey,
  parseSortDir,
  buildOrderBy,
} from "@/lib/sites-query";
import Filters from "@/components/Filters";
import EditableCell from "@/components/EditableCell";
import SortHeader from "@/components/SortHeader";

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

  const sortKey = getSortKey(sp.sort);
  const sortDir = parseSortDir(sp.dir);

  const [rows, total, regions, subs, priorities] = await Promise.all([
    db.workOrder.findMany({
      where,
      orderBy: sortKey === "code" || !sortKey ? buildOrderBy("code", sortDir) : buildOrderBy(sortKey, sortDir),
      skip: 0,
      take: PAGE,
      include: { site: true },
    }),
    db.workOrder.count({ where }),
    db.workOrder.groupBy({ by: ["nfmRegion"], where: { kind: "PM", fiscalYear: fy, AND: [scope] }, orderBy: { nfmRegion: "asc" } }),
    db.workOrder.groupBy({ by: ["subRegion"], where: { kind: "PM", fiscalYear: fy, AND: [scope] }, orderBy: { subRegion: "asc" } }),
    db.site.findMany({
      where: { workOrders: { some: { kind: "PM", fiscalYear: fy, AND: [scope] } } },
      select: { priority: true },
      distinct: ["priority"],
    }),
  ]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rowsFinal =
    page === 1
      ? rows
      : await db.workOrder.findMany({
          where,
          orderBy: sortKey === "code" || !sortKey ? buildOrderBy("code", sortDir) : buildOrderBy(sortKey, sortDir),
          skip: (page - 1) * PAGE,
          take: PAGE,
          include: { site: true },
        });

  const qs = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      fy,
      ...(sp.q && { q: sp.q }),
      ...(sp.region && { region: sp.region }),
      ...(sp.sub && { sub: sp.sub }),
      ...(sp.priority && { priority: sp.priority }),
      ...(sp.status && { status: sp.status }),
      ...(sp.sort && { sort: sp.sort }),
      ...(sp.dir && { dir: sp.dir }),
      ...extra,
    }).toString();

  const priorityList = priorities.map((p) => p.priority).filter((v): v is string => Boolean(v)).sort((a, b) => a.localeCompare(b));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-extrabold">{t("sites_title")}</h1>
          {years.map((y) => (
            <Link key={y.fiscalYear} href={`/dashboard/sites?${new URLSearchParams({ fy: y.fiscalYear, ...(sp.q && { q: sp.q }), ...(sp.region && { region: sp.region }), ...(sp.sub && { sub: sp.sub }), ...(sp.priority && { priority: sp.priority }), ...(sp.status && { status: sp.status }) }).toString()}`}
              className={`rounded-sm px-3 py-1 text-sm font-semibold ${y.fiscalYear === fy ? "bg-acc text-white" : "border border-line bg-card text-acc"}`}>{y.fiscalYear}</Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {editor && <Link href="/dashboard/sites/new" className="btn btn-primary">+ {t("btn_add_site")}</Link>}
          <a href={`/api/export?${qs()}`} className="btn btn-secondary">{t("btn_export")}</a>
          {viewer.role === "admin" && <a href={`/api/template?fy=${fy}`} className="btn btn-ghost">{t("btn_template")}</a>}
        </div>
      </div>

      <Filters
        regions={regions.map((r) => r.nfmRegion)}
        subRegions={subs.map((s) => s.subRegion)}
        priorities={priorityList}
      />

      <div className="overflow-x-auto rounded-lg border border-line bg-card shadow-sm">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-bg/60 text-mut">
            <tr>
              <SortHeader label={t("col_code")} sortKey="code" />
              <SortHeader label={t("col_region")} sortKey="region" />
              <SortHeader label={t("col_sub")} sortKey="sub" />
              <SortHeader label={t("col_priority")} sortKey="priority" />
              <SortHeader label={t("col_power")} sortKey="power" />
              <SortHeader label={t("col_planned")} sortKey="planned" />
              <SortHeader label={t("col_l1")} sortKey="l1" />
              <SortHeader label={t("col_pmqi")} sortKey="pmqi" />
              <SortHeader label={t("col_pkg")} sortKey="pkg" />
              <SortHeader label={t("col_status")} sortKey="status" />
              <th className="px-3 py-2.5 text-start font-semibold">{t("col_review")}</th>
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
                  <td className="px-3 py-2">{r.site.priority ?? "-"}</td>
                  <td className="px-3 py-2">{r.site.powerType ?? "-"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.plannedMonth ? r.plannedMonth.toISOString().slice(0, 7) : "-"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(r.l1VisitDate)}</td>
                  <td className="px-3 py-2 tabular-nums">{r.pmQi != null ? `${r.pmQi}%` : "-"}</td>
                  <td className="px-3 py-2"><EditableCell id={r.id} field="packageStatus" value={r.packageStatus} canEdit={editor} /></td>
                  <td className="px-3 py-2"><EditableCell id={r.id} field="finalStatus" value={r.finalStatus} canEdit={editor} /></td>
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/sites/${r.id}`} className="text-acc hover:underline">{t("col_review")}</Link>
                    {hasNote && <span className="ms-1 text-xs text-plan" title="Notes">*</span>}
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
