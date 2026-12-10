// How often a site needs PM. First matching rule wins. EDIT HERE to change the policy.
export interface Rule { priority?: string; siteClass?: string; months: number }

export const RULES: Rule[] = [
  { priority: "P1", months: 4 },
  { priority: "P2", months: 6 },
  { priority: "P3", months: 12 },
  { priority: "P4", months: 12 },
];
// Used when no rule matches. 6 months is inferred from the sheet (Oct -> Apr -> Oct); change if your policy differs.
export const DEFAULT_MONTHS = 6;

export function intervalFor(priority?: string | null, siteClass?: string | null) {
  const p = (priority ?? "").toUpperCase();
  const c = (siteClass ?? "").toUpperCase();
  const r = RULES.find((x) => (!x.priority || x.priority === p) && (!x.siteClass || x.siteClass === c));
  return { months: r?.months ?? DEFAULT_MONTHS, matched: !!r, priority: r?.priority ?? "", siteClass: r?.siteClass ?? "" };
}

const DAY = 86400000;
export const diffDays = (a: Date, b: Date) => Math.round((+a - +b) / DAY);
export const startOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export const endOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));

/** UTC month arithmetic that clamps the day (31 Oct + 4 months = 28 Feb, not 3 Mar). */
export function addMonths(d: Date, n: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

export type DueState = "none" | "overdue" | "soon" | "ok";

export function suggest(lastDone: Date | null, pendingPlanned: Date | null, months: number, today: Date) {
  if (!lastDone) return { nextDue: null as Date | null, state: "none" as DueState, days: 0, upcoming: [] as Date[], plannedLate: false };
  const nextDue = addMonths(lastDone, months);
  const days = diffDays(nextDue, today); // negative = overdue
  const state: DueState = days < 0 ? "overdue" : days <= 30 ? "soon" : "ok";
  const upcoming = [0, 1, 2, 3].map((k) => addMonths(nextDue, months * k));
  // the sheet plans this site later than the rule allows
  const plannedLate = !!pendingPlanned && +pendingPlanned > +endOfMonth(nextDue);
  return { nextDue, state, days, upcoming, plannedLate };
}
