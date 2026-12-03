import Link from "next/link";
import { db } from "@/lib/db";
import { getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { NONE_COLOR, STATUS_COLOR, STATUS_KEYS, fmtDate, statusKey } from "@/lib/labels";
import { loadDue, utcToday } from "@/lib/due";
import { loadRows, pct, tally } from "@/lib/dashboard-data";
import { HBar, Kpi, Legend, Donut, Panel, StackBar, VBars } from "@/components/charts";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ fy?: string; region?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const { t, lang } = await getT();
  const scope = await workOrderScope(viewer);

  const years = await db.workOrder.groupBy({
    by: ["fiscalYear"], where: { kind: "PM", AND: [scope] }, orderBy: { fiscalYear: "desc" },
  });
  const fy = sp.fy ?? years[0]?.fiscalYear;

  if (!fy) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-card p-8 text-center text-mut">
        {t("no_data")}{" "}
        {viewer.role === "admin"
          ? <Link className="font-semibold text-acc" href="/admin/import">{t("no_data_upload")}</Link>
          : t("no_data_contact")}
      </div>
    );
  }

  const region = sp.region || "";
  const rows = await loadRows({ kind: "PM", fiscalYear: fy, AND: [scope], ...(region ? { nfmRegion: region } : {}) });
  const lastImport = await db.importLog.findFirst({ where: { fiscalYear: fy }, orderBy: { createdAt: "desc" } });

  // ---- numbers
  const total = rows.length;
  const by = tally(rows, () => "all").get("all");
  const n = (s: keyof NonNullable<typeof by>["by"]) => by?.by[s] ?? 0;
  const accepted = n("ACCEPTED");
  const overdue = rows.filter((r) => r.overdue).length;
  const vf = rows.filter((r) => r.vf).length;
  const nok = by?.nok ?? 0;
  const ofTotal = (x: number) => t("pct_of_total", { p: pct(x, total) });

  const kpis = [
    { label: t("kpi_total"), value: total, color: "var(--acc)" },
    { label: t("kpi_accept"), value: `${pct(accepted, total)}%`, color: "var(--ok)", pct: pct(accepted, total), sub: `${accepted} / ${total}` },
    { label: t("kpi_l1"), value: n("PIPELINE_L1"), color: "var(--run)", pct: pct(n("PIPELINE_L1"), total), sub: ofTotal(n("PIPELINE_L1")) },
    { label: t("kpi_nfm"), value: n("PIPELINE_NFM"), color: "var(--plan)", pct: pct(n("PIPELINE_NFM"), total), sub: ofTotal(n("PIPELINE_NFM")) },
    { label: t("kpi_rejected"), value: n("REJECTED"), color: "var(--late)", pct: pct(n("REJECTED"), total), sub: ofTotal(n("REJECTED")) },
    { label: t("kpi_nok"), value: nok, color: "var(--late)", pct: pct(nok, total), sub: ofTotal(nok) },
    { label: t("kpi_overdue"), value: overdue, color: "var(--late)", pct: pct(overdue, total), sub: ofTotal(overdue) },
    { label: t("kpi_vf"), value: vf, color: "var(--acc)", pct: pct(vf, total), sub: ofTotal(vf) },
  ];

  const donut = [...STATUS_KEYS.map((k) => ({ label: t(statusKey(k)), value: n(k), color: STATUS_COLOR[k] })),
    { label: t("status_NONE"), value: n("NONE"), color: NONE_COLOR }];

  const l1Done = rows.filter((r) => r.l1).length;
  const pkgDone = rows.filter((r) => r.pkgDone).length;
  const pkgOk = rows.filter((r) => r.pkg === "OK").length;
  const funnel = [
    [t("funnel_planned"), total, "var(--acc)"], [t("funnel_l1"), l1Done, "var(--run)"],
    [t("funnel_pkg"), pkgDone, "var(--plan)"], [t("funnel_pkgok"), pkgOk, "var(--ok)"], [t("funnel_accepted"), accepted, "var(--ok)"],
  ] as const;

  // breakdown rows: regions, or sub-regions once a region is selected
  const groups = [...tally(rows, (r) => (region ? r.sub : r.region)).entries()].sort((a, b) => b[1].total - a[1].total);

  const weeks = [...tally(rows.filter((r) => r.week != null), (r) => String(r.week)).entries()]
    .sort((a, b) => +a[0] - +b[0]).map(([w, v]) => ({ label: `W${w}`, values: [v.total] }));

  const fmtMonth = new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  const monthMap = new Map<string, { planned: number; done: number }>();
  for (const r of rows) {
    if (!r.planned) continue;
    const k = r.planned.toISOString().slice(0, 7);
    const m = monthMap.get(k) ?? { planned: 0, done: 0 };
    m.planned++;
    if (r.l1) m.done++;
    monthMap.set(k, m);
  }
  const months = [...monthMap.entries()].sort().map(([k, v]) => ({ label: fmtMonth.format(new Date(`${k}-01T00:00:00Z`)), values: [v.planned, v.done] }));

  const priority = [...tally(rows, (r) => r.priority ?? "—").entries()].sort();
  const power = [...tally(rows, (r) => r.power ?? "—").entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  const audits = rows.filter((r) => r.l1Mode === "OFFICE_AUDIT").length;
  const onSite = rows.filter((r) => r.l1Mode === "SITE").length;

  const attention = rows
    .map((r) => ({ r, reasons: [r.status === "REJECTED" && "reason_rejected", r.pkg === "NOK" && "reason_nok", r.overdue && "reason_overdue"].filter(Boolean) as ("reason_rejected" | "reason_nok" | "reason_overdue")[] }))
    .filter((x) => x.reasons.length)
    .sort((a, b) => b.reasons.length - a.reasons.length)
    .slice(0, 8);

  // PM due by rule (looks at every fiscal year, because "last PM" can be in an earlier one)
  const dueAll = await loadDue({ AND: [scope], ...(region ? { nfmRegion: region } : {}) }, utcToday());
  const dueN = (st: string) => dueAll.filter((d) => d.state === st).length;
  const dueTop = dueAll.filter((d) => d.state === "overdue" || d.state === "soon").slice(0, 6);

  const chip = (active: boolean) => `rounded-full px-3 py-1 text-sm font-semibold ${active ? "bg-white text-[#0a3f52]" : "bg-white/15 text-white hover:bg-white/25"}`;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl p-5 text-white shadow-sm" style={{ background: "linear-gradient(135deg,#0f6e8c,#0a3f52)" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold">{t("app_title")}</h1>
            <p className="mt-1 text-sm text-white/80">
              {region ? t("viewing_region", { r: region }) : t("all_regions")}
              {lastImport && ` · ${t("last_import", { d: lastImport.createdAt.toISOString().slice(0, 10) })}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {years.map((y) => (
              <Link key={y.fiscalYear} href={`/dashboard?fy=${y.fiscalYear}${region ? `&region=${encodeURIComponent(region)}` : ""}`} className={chip(y.fiscalYear === fy)}>{y.fiscalYear}</Link>
            ))}
            {region && <Link href={`/dashboard?fy=${fy}`} className={chip(false)}>✕ {t("all_regions")}</Link>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        {kpis.map((k) => <Kpi key={k.label} {...k} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("sec_status")}><Donut segs={donut} center={`${pct(accepted, total)}%`} sub={t("kpi_accept")} /></Panel>
        <Panel title={t("sec_funnel")}>
          <div className="space-y-3">
            {funnel.map(([label, v, color]) => <HBar key={label} label={label} value={v} max={total} color={color} right={`${pct(v, total)}%`} />)}
          </div>
        </Panel>
      </div>

      <Panel title={region ? t("sec_subregions", { r: region }) : t("sec_regions")}
        action={<Legend items={[...STATUS_KEYS.map((k) => ({ label: t(statusKey(k)), color: STATUS_COLOR[k] })), { label: t("status_NONE"), color: NONE_COLOR }]} />}>
        <div className="space-y-3">
          {groups.map(([name, g]) => {
            const body = (
              <>
                <span className="truncate font-semibold">{name}</span>
                <StackBar parts={[...STATUS_KEYS.map((k) => ({ value: g.by[k], color: STATUS_COLOR[k] })), { value: g.by.NONE, color: NONE_COLOR }]} />
                <span className="text-end tabular-nums"><b>{g.total}</b></span>
                <span className="w-24 text-end text-xs text-mut">{t("accept_rate_short", { p: pct(g.accepted, g.total) })}</span>
              </>
            );
            const cls = "grid grid-cols-[minmax(90px,160px)_1fr_36px_96px] items-center gap-3 rounded-lg px-1 py-0.5 text-sm";
            return region
              ? <div key={name} className={cls}>{body}</div>
              : <Link key={name} href={`/dashboard?fy=${fy}&region=${encodeURIComponent(name)}`} className={`${cls} hover:bg-bg`}>{body}</Link>;
          })}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("sec_monthly")} action={<Legend items={[{ label: t("legend_planned"), color: "var(--acc)" }, { label: t("legend_visited"), color: "var(--ok)" }]} />}>
          <VBars items={months} colors={["var(--acc)", "var(--ok)"]} />
        </Panel>
        <Panel title={t("sec_weekly")}><VBars items={weeks} colors={["var(--plan)"]} /></Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={t("sec_priority")}>
          <div className="space-y-3">
            {priority.map(([name, g]) => (
              <div key={name} className="space-y-1">
                <div className="flex justify-between text-sm"><b>{name}</b><span className="text-mut">{t("sites_n", { n: g.total })} · {pct(g.accepted, g.total)}%</span></div>
                <StackBar parts={[...STATUS_KEYS.map((k) => ({ value: g.by[k], color: STATUS_COLOR[k] })), { value: g.by.NONE, color: NONE_COLOR }]} />
              </div>
            ))}
          </div>
        </Panel>
        <Panel title={t("sec_power")}>
          <div className="space-y-3">
            {power.map(([name, g]) => <HBar key={name} label={name} value={g.total} max={power[0]?.[1].total ?? 1} color="var(--acc)" right={`${pct(g.accepted, g.total)}%`} />)}
          </div>
        </Panel>
        <Panel title={t("sec_visits")}>
          <StackBar className="h-4" parts={[{ value: onSite, color: "var(--run)" }, { value: audits, color: "var(--plan)" }]} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-center">
            <div><b className="block text-2xl font-extrabold tabular-nums">{onSite}</b><span className="text-xs text-mut">{t("visit_site")}</span></div>
            <div><b className="block text-2xl font-extrabold tabular-nums">{audits}</b><span className="text-xs text-mut">{t("visit_audit")}</span></div>
          </div>
        </Panel>
      </div>

      <Panel title={t("due_title")} action={<Link className="text-sm font-semibold text-acc" href="/dashboard/due">{t("view_all")}</Link>}>
        <div className="mb-4 grid grid-cols-3 gap-3 text-center">
          {([["h_state_overdue", "overdue", "var(--late)"], ["due_k_soon", "soon", "var(--plan)"], ["due_k_ok", "ok", "var(--ok)"]] as const).map(([k, st, c]) => (
            <div key={st} className="rounded-xl bg-bg p-3"><b className="block text-2xl font-extrabold tabular-nums" style={{ color: c }}>{dueN(st)}</b><span className="text-xs text-mut">{t(k)}</span></div>
          ))}
        </div>
        {dueTop.length === 0 ? (
          <p className="py-2 text-center text-sm text-mut">{t("due_none_rows")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {dueTop.map((d) => (
              <li key={d.code} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Link className="w-20 font-bold text-acc" href={`/dashboard/history?code=${encodeURIComponent(d.code)}`}>{d.code}</Link>
                <span className="flex-1 text-mut">{d.region} · {[d.priority, d.cls].filter(Boolean).join(" ")}</span>
                <span className="tabular-nums text-mut">{fmtDate(d.nextDue)}</span>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: d.state === "overdue" ? "var(--late)" : "var(--plan)" }}>
                  {d.state === "overdue" ? t("h_overdue_by", { n: -d.days }) : t("h_in_days", { n: d.days })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("sec_attention")} action={<Link className="text-sm font-semibold text-acc" href={`/dashboard/sites?fy=${fy}&status=REJECTED`}>{t("view_all")}</Link>}>
        {attention.length === 0 ? (
          <p className="py-4 text-center text-sm text-mut">{t("nothing_attention")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {attention.map(({ r, reasons }) => (
              <li key={r.code} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Link className="w-20 font-bold text-acc" href={`/dashboard/sites?fy=${fy}&q=${encodeURIComponent(r.code)}`}>{r.code}</Link>
                <span className="flex-1 text-mut">{r.region} · {r.sub}</span>
                {reasons.map((k) => <span key={k} className="rounded-full bg-late px-2.5 py-0.5 text-xs font-semibold text-white">{t(k)}</span>)}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
