import { intervalFor, suggest, type DueState } from "./pm-rules";
import { doneDates, pendingPlanned, type WoLite } from "./site-history";

export interface DueInput extends WoLite {
  siteCode: string; nfmRegion: string; subRegion: string;
  site: { priority: string | null; siteClass: string | null };
}
export interface DueRow {
  code: string; region: string; sub: string; priority: string | null; cls: string | null;
  months: number; matched: boolean;
  lastDone: Date | null; nextDue: Date | null; days: number; state: DueState; plannedLate: boolean;
}

const ORDER: Record<DueState, number> = { overdue: 0, soon: 1, ok: 2, none: 3 };

/** One row per site: last PM across ALL fiscal years, the rule interval, and when the next PM is due. */
export function computeDue(rows: DueInput[], today: Date): DueRow[] {
  const bySite = new Map<string, DueInput[]>();
  for (const r of rows) {
    const list = bySite.get(r.siteCode);
    if (list) list.push(r); else bySite.set(r.siteCode, [r]);
  }
  const out: DueRow[] = [];
  for (const [code, list] of bySite) {
    list.sort((a, b) => a.fiscalYear.localeCompare(b.fiscalYear));
    const latest = list[list.length - 1];
    const done = doneDates(list, today);
    const lastDone = done.at(-1)?.date ?? null;
    const rule = intervalFor(latest.site.priority, latest.site.siteClass);
    const s = suggest(lastDone, pendingPlanned(list, done, today), rule.months, today);
    out.push({
      code, region: latest.nfmRegion, sub: latest.subRegion, priority: latest.site.priority, cls: latest.site.siteClass,
      months: rule.months, matched: rule.matched, lastDone, nextDue: s.nextDue, days: s.days, state: s.state, plannedLate: s.plannedLate,
    });
  }
  // most urgent first: overdue (most late first), then due soon, then on track, then no history
  return out.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.days - b.days || a.code.localeCompare(b.code));
}

export type DueFilter = "attention" | "overdue" | "soon" | "ok" | "none";
export const DUE_FILTERS: DueFilter[] = ["attention", "overdue", "soon", "ok", "none"];

export function filterDue(rows: DueRow[], region: string, state: DueFilter): DueRow[] {
  return rows.filter((r) => (!region || r.region === region) && (state === "attention" ? r.state === "overdue" || r.state === "soon" : r.state === state));
}
