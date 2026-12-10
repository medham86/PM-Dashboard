import Link from "next/link";
import { cookies } from "next/headers";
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
  parseSize,
} from "@/lib/sites-query";
import Filters from "@/components/Filters";
import EditableCell from "@/components/EditableCell";
import SortHeader from "@/components/SortHeader";
import RowsPerPageControl from "@/components/RowsPerPageControl";
import SitesExportMenu from "@/components/SitesExportMenu";

const SIZE_OPTIONS = [10, 25, 50, 100];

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
  const cookieStore = await cookies();
  const cookieSize = cookieStore.get("pm_sites_size")?.value;
  const size = parseSize(sp.size ?? sp.per, parseSize(cookieSize, 25));

  const orderBy = sortKey === "code" || !sortKey ? buildOrderBy("code", sortDir) : buildOrderBy(sortKey, sortDir);

  const [total, regions, subs, priorities] = await Promise.all([
    db.workOrder.count({ where }),
    db.workOrder.groupBy({ by: ["nfmRegion"], where: { kind: "PM", fiscalYear: fy, AND: [scope] }, orderBy: { nfmRegion: "asc" } }),
    db.workOrder.groupBy({ by: ["subRegion"], where: { kind: "PM", fiscalYear: fy, AND: [scope] }, orderBy: { subRegion: "asc" } }),
    db.site.findMany({
      where: { workOrders: { some: { kind: "PM", fiscalYear: fy, AND: [scope] } } },
      select: { priority: true },
      distinct: ["priority"],
    }),
  ]);

  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rowsFinal = await db.workOrder.findMany({
    where,
    orderBy,
    skip: (page - 1) * size,
    take: size,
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
      ...(size !== 25 && { size: String(size) }),
      ...extra,
    }).toString();

  const priorityList = priorities.map((p) => p.priority).filter((v): v is string => Boolean(v)).sort((a, b) => a.localeCompare(b));
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(page * size, total);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-extrabold">{t("sites_title")}</h1>
          {years.map((y) => (
            <Link
              key={y.fiscalYear}
              href={`/dashboard/sites?${new URLSearchParams({ fy: y.fiscalYear, ...(sp.q && { q: sp.q }), ...(sp.region && { region: sp.region }), ...(sp.sub && { sub: sp.sub }), ...(sp.priority && { priority: sp.priority }), ...(sp.status && { status: sp.status }) }).toString()}`}
              className={`rounded-sm px-3 py-1 text-sm font-semibold ${y.fiscalYear === fy ? "bg-acc text-white" : "border border-line bg-card text-acc"}`}
            >
              {y.fiscalYear}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editor && <Link href="/dashboard/sites/new" className="btn btn-primary">+ {t("btn_add_site")}</Link>}
          <SitesExportMenu
            xlsxHref={`/api/export?${qs()}`}
            csvHref={`/api/export?${qs({ format: "csv" })}`}
            labelExcel={t("export_excel")}
            labelCsv={t("export_csv")}
            labelExcelLong={`${t("export_excel")} (.xlsx)`}
          />
          {viewer.role === "admin" && <a href={`/api/template?fy=${fy}`} className="btn btn-ghost">{t("btn_template")}</a>}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1600px] px-4 md:px-6 space-y-4">
        <Filters
          regions={regions.map((r) => r.nfmRegion)}
          subRegions={subs.map((s) => s.subRegion)}
          priorities={priorityList}
        />
        <div className="w-full rounded-lg border border-line bg-card shadow-sm">
          <div className="hidden lg:block">
            <table className="w-full table-fixed text-[13px] text-ink">
              <colgroup>
                <col style={{ width: "8%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "6%" }} />
                <col style={{ width: "17%" }} className="hidden xl:table-column" />
                <col style={{ width: "8%" }} className="hidden xl:table-column" />
                <col style={{ width: "9%" }} />
                <col style={{ width: "6%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "10%" }} />
                <col style={{ width: "5%" }} />
              </colgroup>
              <thead className={`h-10 ${total > 25 ? "sticky top-0 z-10" : ""}`} style={{ backgroundColor: "color-mix(in srgb, var(--ink) 6%, var(--card))", borderBottom: "1px solid var(--line)" }}>
                <tr>
                  <SortHeader label={t("col_code")} sortKey="code" title={t("col_code")} center />
                  <SortHeader label={t("col_region")} sortKey="region" title={t("col_region")} />
                  <SortHeader label={t("col_sub")} sortKey="sub" title={t("col_sub")} />
                  <SortHeader label={t("col_priority")} sortKey="priority" title={t("col_priority")}  />
                  <th className="hidden px-2 py-2 text-center font-semibold text-muted xl:table-cell text-[11px] sm:text-xs tracking-normal [html[lang='en']_&]:tracking-wide" title={t("col_power")}>
                    <span className="whitespace-nowrap">{t("col_power")}</span>
                  </th>
                  <th className="hidden px-2 py-2 xl:table-cell"><SortHeader label={t("col_planned")} sortKey="planned" shortLabel="Planned" title={t("col_planned")} center /></th>
                  <SortHeader label={t("col_l1")} sortKey="l1" title={t("col_l1")} center />
                  <SortHeader label={t("col_pmqi")} sortKey="pmqi" title={t("col_pmqi")} center />
                  <SortHeader label={t("col_pkg")} sortKey="pkg" title={t("col_pkg")} center />
                  <SortHeader label={t("col_status")} sortKey="status" title={t("col_status")} center />
                  <th className="px-2 py-2 text-center text-[11px] font-semibold text-muted sm:text-xs tracking-normal [html[lang='en']_&]:tracking-wide" title={t("col_review")}>{t("col_review")}</th>
                </tr>
              </thead>
              <tbody>
                {rowsFinal.map((r) => {
                  const reviewLabel = t("review_label", { code: r.siteCode });
                  return (
                    <tr key={r.id} className="border-t border-line hover:bg-bg/40">
                      <td className="truncate px-2 py-2 text-center font-bold" title={r.siteCode}>
                        <Link href={`/dashboard/history?code=${encodeURIComponent(r.siteCode)}`} className="text-acc hover:underline" dir="ltr">{r.siteCode}</Link>
                      </td>
                      <td className="truncate px-2 py-2 text-center" title={r.nfmRegion}>{r.nfmRegion}</td>
                      <td className="px-2 py-2 text-center">
                        <div className="truncate" title={r.subRegion}>{r.subRegion}</div>
                        <div className="truncate text-xs text-muted xl:hidden" title={r.site.powerType ?? ""}>{r.site.powerType ?? "-"}</div>
                      </td>
                      <td className="px-2 py-2 text-center">{r.site.priority ?? "-"}</td>
                      <td className="hidden truncate px-2 py-2 text-center xl:table-cell" title={r.site.powerType ?? ""}>{r.site.powerType ?? "-"}</td>
                      <td className="hidden px-2 py-2 text-center tabular-nums xl:table-cell" dir="ltr">{r.plannedMonth ? r.plannedMonth.toISOString().slice(0, 7) : "-"}</td>
                      <td className="px-2 py-2 text-center tabular-nums" dir="ltr">{r.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(r.l1VisitDate)}</td>
                      <td className="px-2 py-2 text-center tabular-nums" dir="ltr">{r.pmQi != null ? `${r.pmQi}%` : "-"}</td>
                      <td className="px-2 py-2 text-center"><EditableCell id={r.id} field="packageStatus" value={r.packageStatus} canEdit={editor} /></td>
                      <td className="px-2 py-2 text-center"><EditableCell id={r.id} field="finalStatus" value={r.finalStatus} canEdit={editor} /></td>
                      <td className="px-2 py-2 text-center">
                        <Link href={`/dashboard/sites/${r.id}`} className="text-acc hover:underline" aria-label={reviewLabel}>{t("col_review")}</Link>
                      </td>
                    </tr>
                  );
                })}
                {!rowsFinal.length && <tr><td colSpan={11} className="px-3 py-8 text-center text-muted">{t("no_results")}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 p-3 lg:hidden">
            {rowsFinal.map((r) => {
              const reviewLabel = t("review_label", { code: r.siteCode });
              return (
                <div key={r.id} className="rounded-lg border border-line bg-bg/30 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/dashboard/history?code=${encodeURIComponent(r.siteCode)}`} className="font-bold text-acc hover:underline" dir="ltr">{r.siteCode}</Link>
                    <Link href={`/dashboard/sites/${r.id}`} className="text-acc hover:underline" aria-label={reviewLabel}>{t("col_review")}</Link>
                  </div>
                  <div className="mt-1 text-muted">{r.nfmRegion} • {r.subRegion}</div>
                  <div className="mt-1 text-xs text-muted">{t("col_power")}: {r.site.powerType ?? "-"}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span>{t("col_priority")}: {r.site.priority ?? "-"}</span>
                    <span dir="ltr">{t("col_l1")}: {r.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(r.l1VisitDate)}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3">
                    <div><div className="text-xs text-muted">{t("col_pkg")}</div><EditableCell id={r.id} field="packageStatus" value={r.packageStatus} canEdit={editor} /></div>
                    <div><div className="text-xs text-muted">{t("col_status")}</div><EditableCell id={r.id} field="finalStatus" value={r.finalStatus} canEdit={editor} /></div>
                  </div>
                </div>
              );
            })}
            {!rowsFinal.length && <div className="px-3 py-8 text-center text-muted">{t("no_results")}</div>}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>
            Showing <span dir="ltr" className="inline-block">{from}–{to}</span> of <span dir="ltr" className="inline-block">{total}</span> sites — page <span dir="ltr" className="inline-block">{page}</span> of <span dir="ltr" className="inline-block">{pages}</span>
          </span>
          <span className="flex items-center gap-2">
            {page > 1 ? (
              <Link className="btn btn-ghost h-9 px-3" href={`/dashboard/sites?${qs({ page: String(page - 1) })}`}>{t("prev")}</Link>
            ) : (
              <span className="btn btn-ghost h-9 px-3 opacity-50 pointer-events-none">{t("prev")}</span>
            )}
            <span className="flex items-center gap-1">
              {(() => {
                const items: (number | "ellipsis")[] = [];
                const windowSize = 2;
                const start = Math.max(2, page - windowSize);
                const end = Math.min(pages - 1, page + windowSize);
                items.push(1);
                if (start > 2) items.push("ellipsis");
                for (let pNum = start; pNum <= end; pNum++) items.push(pNum);
                if (end < pages - 1) items.push("ellipsis");
                if (pages > 1) items.push(pages);
                return items.map((it, idx) => {
                  if (it === "ellipsis") return <span key={`e-${idx}`} className="px-1 text-muted">…</span>;
                  const pNum = it as number;
                  return (
                    <Link
                      key={pNum}
                      href={`/dashboard/sites?${qs({ page: String(pNum) })}`}
                      aria-current={pNum === page ? "page" : undefined}
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-md border text-sm font-semibold ${pNum === page ? "border-acc bg-acc/10 text-acc" : "border-line bg-card text-ink hover:bg-bg"}`}
                    >
                      {pNum}
                    </Link>
                  );
                });
              })()}
            </span>
            {page < pages ? (
              <Link className="btn btn-ghost h-9 px-3" href={`/dashboard/sites?${qs({ page: String(page + 1) })}`}>{t("next")}</Link>
            ) : (
              <span className="btn btn-ghost h-9 px-3 opacity-50 pointer-events-none">{t("next")}</span>
            )}
          </span>
          <RowsPerPageControl size={size} options={SIZE_OPTIONS} label={t("rows_per_page")} />
        </div>
      </div>
    </div>
  );
}
