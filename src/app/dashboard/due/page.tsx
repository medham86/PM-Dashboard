import Link from "next/link";
import { canEdit, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import { loadDue, utcToday } from "@/lib/due";
import { DUE_FILTERS, filterDue, type DueFilter } from "@/lib/due-calc";
import { Kpi } from "@/components/charts";
import DueFilters from "@/components/DueFilters";

const PAGE = 50;
const STATE_COLOR = { overdue: "var(--late)", soon: "var(--plan)", ok: "var(--ok)", none: "var(--none)" } as const;

export default async function Due({ searchParams }: { searchParams: Promise<{ region?: string; state?: string; page?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const { t } = await getT();
  const scope = await workOrderScope(viewer);
  const region = sp.region ?? "";
  const state: DueFilter = DUE_FILTERS.includes(sp.state as DueFilter) ? (sp.state as DueFilter) : "attention";
  const page = Math.max(1, Number(sp.page) || 1);

  const all = await loadDue({ AND: [scope] }, utcToday());
  const regions = [...new Set(all.map((r) => r.region))].sort();
  const inRegion = region ? all.filter((r) => r.region === region) : all;
  const n = (s: string) => inRegion.filter((r) => r.state === s).length;

  const rows = filterDue(all, region, state);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const qs = (extra: Record<string, string> = {}) => new URLSearchParams({ ...(region && { region }), state, ...extra }).toString();
  const label = { overdue: t("h_state_overdue"), soon: t("h_state_soon"), ok: t("h_state_ok"), none: t("due_k_none") };
  const th = "px-3 py-2.5 text-start font-semibold";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold">{t("due_title")}</h1>
        {canEdit(viewer) && <a href={`/api/due-export?${qs()}`} className="rounded-xl border border-acc px-4 py-2 text-sm font-semibold text-acc">{t("btn_export")}</a>}
      </div>
      <p className="text-sm text-mut">{t("due_help")}</p>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
        <Kpi label={t("h_state_overdue")} value={n("overdue")} color="var(--late)" />
        <Kpi label={t("due_k_soon")} value={n("soon")} color="var(--plan)" />
        <Kpi label={t("due_k_ok")} value={n("ok")} color="var(--ok)" />
        <Kpi label={t("due_k_none")} value={n("none")} color="var(--none)" />
        <Kpi label={t("due_k_late")} value={inRegion.filter((r) => r.plannedLate).length} color="var(--plan)" />
      </div>

      <DueFilters regions={regions} />

      <div className="overflow-x-auto rounded-2xl border border-line bg-card shadow-sm">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-bg/60 text-mut">
            <tr>{[t("col_code"), t("col_region"), t("col_sub"), t("col_priority"), t("due_rule"), t("h_last_pm"), t("h_next_due"), t("due_state")].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.code} className="border-t border-line hover:bg-bg/40">
                <td className="px-3 py-2 font-bold"><Link className="text-acc hover:underline" href={`/dashboard/history?code=${encodeURIComponent(r.code)}`}>{r.code}</Link></td>
                <td className="px-3 py-2">{r.region}</td>
                <td className="px-3 py-2">{r.sub}</td>
                <td className="px-3 py-2">{[r.priority, r.cls].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-3 py-2">{t("due_every", { m: r.months })}</td>
                <td className="px-3 py-2 tabular-nums">{fmtDate(r.lastDone)}</td>
                <td className="px-3 py-2 tabular-nums">{fmtDate(r.nextDue)}{r.plannedLate && <span title={t("due_late_flag")} className="ms-1 text-plan">⚠</span>}</td>
                <td className="px-3 py-2">
                  <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: STATE_COLOR[r.state] }}>
                    {label[r.state]}{r.state === "overdue" ? ` · ${-r.days}` : r.state === "soon" ? ` · ${r.days}` : ""}
                  </span>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-mut">{t("due_none_rows")}</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-mut">
        <span>{t("showing", { n: rows.length, p: page, pages })}</span>
        <span className="flex gap-4 font-semibold text-acc">
          {page > 1 && <Link href={`/dashboard/due?${qs({ page: String(page - 1) })}`}>{t("prev")}</Link>}
          {page < pages && <Link href={`/dashboard/due?${qs({ page: String(page + 1) })}`}>{t("next")}</Link>}
        </span>
      </div>
    </div>
  );
}
