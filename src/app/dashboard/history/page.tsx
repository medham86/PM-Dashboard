import Link from "next/link";
import { Fragment } from "react";
import type { FinalStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";

import { getT } from "@/lib/i18n/server";
import { NONE_COLOR, STATUS_COLOR, fmtDate, statusKey } from "@/lib/labels";
import { diffDays, intervalFor, suggest } from "@/lib/pm-rules";
import { avgGapMonths, doneDates, pendingPlanned, statusEvents } from "@/lib/site-history";
import { Kpi, Panel } from "@/components/charts";
import SiteSearch from "@/components/SiteSearch";
import Timeline, { type TLEvent } from "@/components/Timeline";

const STATE_COLOR = { overdue: "var(--late)", soon: "var(--plan)", ok: "var(--ok)", none: "var(--none)" } as const;

export default async function History({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const code = (await searchParams).code?.trim() ?? "";
  const viewer = await getViewer();
  const { t, lang } = await getT();
  const editor = canEditRecords(viewer);

  const header = (
    <div className="space-y-3">
      <h1 className="text-xl font-extrabold">{t("hist_title")}</h1>
      <SiteSearch initial={code} />
    </div>
  );

  if (!code) return <div className="space-y-4">{header}<p className="text-sm text-mut">{t("hist_hint")}</p></div>;

  try {
    const scope = await workOrderScope(viewer);
    const wos = await db.workOrder.findMany({
      where: { kind: "PM", AND: [scope], siteCode: { equals: code, mode: "insensitive" } },
      orderBy: { fiscalYear: "asc" },
      include: { site: true },
    });
    if (!wos.length) return <div className="space-y-4">{header}<p className="rounded-lg border border-late bg-card p-4 text-sm font-semibold text-late">{t("hist_not_found", { code })}</p></div>;

    const site = wos[0].site;
    const logs = await db.auditLog.findMany({ where: { siteCode: site.code, field: { in: ["finalStatus", "packageStatus"] } }, orderBy: { createdAt: "asc" } });

    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const rule = intervalFor(site.priority, site.siteClass);
    const done = doneDates(wos, today);
    const lastDone = done.at(-1)?.date ?? null;
    const planned = pendingPlanned(wos, done, today);
    const sug = suggest(lastDone, planned, rule.months, today);
    const gap = avgGapMonths(done);

    const finalEv = statusEvents(wos, logs, "finalStatus");
    const pkgEv = statusEvents(wos, logs, "packageStatus");
    const count = (ev: typeof finalEv, v: string) => ev.filter((e) => e.value === v).length;
    const changes = [...finalEv.map((e) => ({ ...e, field: "finalStatus" as const })), ...pkgEv.map((e) => ({ ...e, field: "packageStatus" as const }))]
      .sort((a, b) => +b.at - +a.at).slice(0, 30);
    const show = (field: "finalStatus" | "packageStatus", v: string | null) =>
      !v ? "—" : field === "finalStatus" ? t(statusKey(v as FinalStatus)) : v;

    const events: TLEvent[] = [
      ...wos.filter((w) => w.plannedMonth).map((w): TLEvent => ({ kind: "planned", date: w.plannedMonth!, title: `${t("tl_planned")} · ${w.fiscalYear}` })),
      ...done.map((d): TLEvent => ({
        kind: "done", date: d.date, color: d.finalStatus ? STATUS_COLOR[d.finalStatus as FinalStatus] : NONE_COLOR,
        title: `${t("tl_done")}${d.finalStatus ? ` · ${t(statusKey(d.finalStatus as FinalStatus))}` : ""}`,
      })),
      ...sug.upcoming.map((d): TLEvent => ({ kind: "suggested", date: d, title: t("tl_suggested") })),
    ];
    const locale = lang === "ar" ? "ar-u-nu-latn" : "en-GB";
    const fMonth = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" });

    const Pill = ({ s }: { s: FinalStatus | null }) =>
      s ? <span className="badge" style={{ background: STATUS_COLOR[s] }}>{t(statusKey(s))}</span> : <>—</>;
    const stateLabel = { overdue: t("h_state_overdue"), soon: t("h_state_soon"), ok: t("h_state_ok"), none: "" }[sug.state];
    const nextSub = sug.state === "none" ? t("h_no_history") : `${stateLabel} · ${sug.days < 0 ? t("h_overdue_by", { n: -sug.days }) : t("h_in_days", { n: sug.days })}`;
    const th = "px-3 py-2.5 text-start font-semibold";

    return (
      <div className="space-y-4">
        {header}

      <div className="rounded-lg p-5 text-white shadow-sm" style={{ background: "linear-gradient(135deg,#0f6e8c,#0a3f52)" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-3xl font-extrabold">{site.code}</h2>
            <p className="mt-1 text-sm text-white/80">{site.nfmRegion} · {site.subRegion}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {[site.priority, site.siteClass, site.powerType].filter(Boolean).map((b) => <span key={b} className="rounded-md bg-white/15 px-3 py-1">{b}</span>)}
          </div>
        </div>
          <p className="mt-3 text-sm text-white/90">
            {rule.matched ? t("h_rule", { p: rule.priority, c: rule.siteClass, m: rule.months }) : t("h_rule_default", { m: rule.months })}
            {gap != null && ` · ${t("h_avg_gap", { m: gap })}`}
          </p>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          <Kpi label={t("h_done")} value={done.length} color="var(--acc)" />
          <Kpi label={t("h_accepted")} value={count(finalEv, "ACCEPTED")} color="var(--ok)" />
          <Kpi label={t("h_rejected")} value={count(finalEv, "REJECTED")} color="var(--late)" />
          <Kpi label={t("kpi_nok")} value={count(pkgEv, "NOK")} color="var(--late)" />
          <Kpi label={t("h_last_pm")} value={fmtDate(lastDone)} color="var(--run)" sub={lastDone ? t("h_days_ago", { n: diffDays(today, lastDone) }) : t("h_no_history")} />
          <Kpi label={t("h_next_due")} value={fmtDate(sug.nextDue)} color={STATE_COLOR[sug.state]} sub={nextSub} />
        </div>

        <Panel title={t("sec_timeline")}>
          {events.length ? (
            <Timeline events={events} today={today} locale={locale} labels={{ done: t("tl_done"), planned: t("tl_planned"), suggested: t("tl_suggested"), today: t("tl_today") }} />
          ) : <p className="py-6 text-center text-sm text-mut">{t("tl_empty")}</p>}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={t("sec_suggested")}>
            {sug.upcoming.length ? (
              <>
                <ol className="space-y-2 text-sm">
                  {sug.upcoming.map((d, i) => (
                    <li key={+d} className="flex items-center gap-3">
                      <span className="grid size-6 place-items-center rounded-full text-xs font-bold text-white" style={{ background: i === 0 ? STATE_COLOR[sug.state] : "var(--none)" }}>{i + 1}</span>
                      <b className="tabular-nums">{fmtDate(d)}</b>
                      {i === 0 && sug.state !== "ok" && <span className="text-xs font-semibold" style={{ color: STATE_COLOR[sug.state] }}>{stateLabel}</span>}
                    </li>
                  ))}
                </ol>
                {sug.plannedLate && planned && sug.nextDue && (
                  <p className="mt-4 rounded-md border border-plan p-3 text-sm text-plan">{t("sug_plan_late", { planned: fMonth.format(planned), due: fMonth.format(sug.nextDue) })}</p>
                )}
              </>
            ) : <p className="text-sm text-mut">{t("h_no_history")}</p>}
          </Panel>

          <Panel title={t("sec_changes")}>
            {changes.length ? (
              <ul className="max-h-72 divide-y divide-line overflow-auto text-sm">
                {changes.map((c, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="tabular-nums text-mut">{c.at.toISOString().slice(0, 10)}</span>
                    <span className="text-xs text-mut">{t(c.field === "finalStatus" ? "col_status" : "col_pkg")}</span>
                    <span>{show(c.field, c.old)} → <b>{show(c.field, c.value)}</b></span>
                    {c.source === "snapshot" ? <span className="text-xs text-mut">({t("chg_snapshot")})</span> : editor && c.by && <span className="text-xs text-mut">{t("chg_by", { u: c.by })}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-mut">{t("chg_none")}</p>}
          </Panel>
        </div>

        <Panel title={t("sec_cycles")}>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-mut">
                <tr>{(["fy", "col_planned", "c_prev", "c_current", "col_l1", "c_vf", "c_pkgdate", "col_pkg", "col_status", "hist_qi"] as const).map((k) => <th key={k} className={th}>{t(k)}</th>)}</tr>
              </thead>
              <tbody>
                {[...wos].reverse().map((w) => {
                  const hasExtra = Boolean(w.nfmAuditor || w.pkgIssueDetails || w.nfmSnag);
                  return (
                    <Fragment key={w.id}>
                      <tr className="border-t border-line">
                        <td className="px-3 py-2 font-bold">{w.fiscalYear}</td>
                        <td className="px-3 py-2 tabular-nums">{w.plannedMonth ? w.plannedMonth.toISOString().slice(0, 7) : "—"}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtDate(w.prevPmDate)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtDate(w.currentPmDate)}</td>
                        <td className="px-3 py-2 tabular-nums">{w.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(w.l1VisitDate)}</td>
                        <td className="px-3 py-2 tabular-nums">{w.vfVisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(w.vfVisitDate)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtDate(w.packageDate)}{w.packageWeek ? ` (W${w.packageWeek})` : ""}</td>
                        <td className="px-3 py-2">{w.packageStatus ?? "—"}</td>
                        <td className="px-3 py-2"><Pill s={w.finalStatus} /></td>
                        <td className="px-3 py-2 tabular-nums">{w.pmQi != null ? `${w.pmQi}%` : "—"}</td>
                      </tr>
                      {hasExtra && (
                        <tr className="border-t border-line bg-bg/30">
                          <td colSpan={10} className="px-3 py-2 text-xs">
                            <details>
                              <summary className="cursor-pointer font-semibold text-acc">{t("hist_notes")}</summary>
                              <div className="mt-2 space-y-1">
                                <p><span className="text-mut">{t("hist_auditor")}:</span> {w.nfmAuditor || "—"}</p>
                                {w.pkgIssueDetails && <div><span className="text-mut">{t("hist_issue")}:</span><pre className="mt-1 whitespace-pre-wrap">{w.pkgIssueDetails}</pre></div>}
                                {w.nfmSnag && <div><span className="text-mut">{t("hist_snag")}:</span><pre className="mt-1 whitespace-pre-wrap">{w.nfmSnag}</pre></div>}
                              </div>
                            </details>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <p className="text-xs text-mut">{t("hist_note")}</p>
        <Link href="/dashboard/sites" className="text-sm font-semibold text-acc">← {t("nav_sites")}</Link>
      </div>
    );
  } catch (e) {
    console.error("history page failed:", e);
    throw e;
  }
}
