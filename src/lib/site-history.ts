// Pure helpers (no imports) so they are easy to test.
export interface WoLite {
  id: number; fiscalYear: string;
  plannedMonth: Date | null; prevPmDate: Date | null; currentPmDate: Date | null;
  l1VisitDate: Date | null; finalStatus: string | null; packageStatus: string | null;
  createdAt: Date; updatedAt: Date;
}
export interface LogLite {
  workOrderId: number | null; field: string | null; oldValue: string | null; newValue: string | null;
  createdAt: Date; userName: string | null;
}
export interface StatusEvent { at: Date; fy: string; old: string | null; value: string | null; by: string | null; source: "log" | "snapshot" }

type Field = "finalStatus" | "packageStatus";

/**
 * Every time a status was set: logged changes (imports + edits in the app), plus a "snapshot" for
 * cycles that have no log yet (imported before logging existed) so they still count once.
 */
export function statusEvents(wos: WoLite[], logs: LogLite[], field: Field): StatusEvent[] {
  const out: StatusEvent[] = [];
  for (const w of wos) {
    const mine = logs.filter((l) => l.workOrderId === w.id && l.field === field).sort((a, b) => +a.createdAt - +b.createdAt);
    if (mine.length) {
      // the status the cycle had before the first logged change still happened
      if (mine[0].oldValue) out.push({ at: w.createdAt, fy: w.fiscalYear, old: null, value: mine[0].oldValue, by: null, source: "snapshot" });
      for (const l of mine) out.push({ at: l.createdAt, fy: w.fiscalYear, old: l.oldValue, value: l.newValue, by: l.userName, source: "log" });
    } else if (w[field]) {
      out.push({ at: w.updatedAt, fy: w.fiscalYear, old: null, value: w[field], by: null, source: "snapshot" });
    }
  }
  return out.sort((a, b) => +a.at - +b.at);
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Dates a PM was actually done (not in the future), de-duplicated, oldest first. */
export function doneDates(wos: WoLite[], today: Date) {
  const seen = new Map<string, { date: Date; fy: string; finalStatus: string | null }>();
  const add = (date: Date | null, fy: string, finalStatus: string | null) => {
    if (!date || +date > +today || seen.has(day(date))) return;
    seen.set(day(date), { date, fy, finalStatus });
  };
  const ordered = [...wos].sort((a, b) => a.fiscalYear.localeCompare(b.fiscalYear));
  for (const w of ordered) { add(w.l1VisitDate, w.fiscalYear, w.finalStatus); add(w.currentPmDate, w.fiscalYear, w.finalStatus); }
  for (const w of ordered) add(w.prevPmDate, "", null); // earlier cycle: outcome unknown unless it was seen above
  return [...seen.values()].sort((a, b) => +a.date - +b.date);
}

/** Earliest planned month that is still ahead and has no PM done inside it. */
export function pendingPlanned(wos: WoLite[], done: { date: Date }[], today: Date): Date | null {
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const ym = (d: Date) => d.toISOString().slice(0, 7);
  const doneMonths = new Set(done.map((d) => ym(d.date)));
  const c = wos.map((w) => w.plannedMonth).filter((d): d is Date => !!d && +d >= +first && !doneMonths.has(ym(d)));
  return c.length ? new Date(Math.min(...c.map((d) => +d))) : null;
}

export function avgGapMonths(done: { date: Date }[]): number | null {
  if (done.length < 2) return null;
  const span = +done[done.length - 1].date - +done[0].date;
  return Math.round((span / (done.length - 1) / 86400000 / 30.44) * 10) / 10;
}
