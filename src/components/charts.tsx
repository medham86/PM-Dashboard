import type { ReactNode } from "react";

export function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-5 shadow-sm ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-extrabold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, color, pct }: { label: string; value: ReactNode; sub?: string; color: string; pct?: number }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <p className="text-xs font-semibold text-mut">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tabular-nums leading-tight">{value}</p>
      {pct != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
        </div>
      )}
      {sub && <p className="mt-1.5 text-xs text-mut">{sub}</p>}
    </div>
  );
}

export interface Seg { label: string; value: number; color: string }

export function Donut({ segs, center, sub }: { segs: Seg[]; center: ReactNode; sub: string }) {
  const total = segs.reduce((a, s) => a + s.value, 0);
  let acc = 0;
  const stops = segs
    .filter((s) => s.value > 0)
    .map((s) => { const a = (acc / total) * 100; acc += s.value; return `${s.color} ${a}% ${(acc / total) * 100}%`; })
    .join(",");
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative size-40 shrink-0 rounded-full" style={{ background: total ? `conic-gradient(${stops})` : "var(--line)" }}>
        <div className="absolute inset-[16%] grid place-items-center rounded-full bg-card text-center">
          <div>
            <b className="block text-2xl font-extrabold leading-none tabular-nums">{center}</b>
            <span className="text-xs text-mut">{sub}</span>
          </div>
        </div>
      </div>
      <ul className="min-w-40 flex-1 space-y-2 text-sm">
        {segs.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <i className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="flex-1 truncate">{s.label}</span>
            <b className="tabular-nums">{s.value}</b>
            <span className="w-10 text-end text-xs text-mut tabular-nums">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StackBar({ parts, className = "h-2.5" }: { parts: { value: number; color: string }[]; className?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <span className={`flex overflow-hidden rounded-full bg-bg ${className}`}>
      {parts.map((p, i) => <span key={i} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
    </span>
  );
}

export function HBar({ label, value, max, color, right }: { label: string; value: number; max: number; color: string; right?: string }) {
  return (
    <div className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-bg">
        <span className="block h-full rounded-full" style={{ width: `${max ? (value / max) * 100 : 0}%`, background: color }} />
      </span>
      <span className="text-end tabular-nums"><b>{value}</b>{right && <span className="ms-2 text-xs text-mut">{right}</span>}</span>
    </div>
  );
}

/** Vertical grouped bars. Forced LTR so time always runs left to right, even in Arabic. */
export function VBars({ items, colors }: { items: { label: string; values: number[] }[]; colors: string[] }) {
  const max = Math.max(1, ...items.flatMap((i) => i.values));
  if (!items.length) return <p className="py-6 text-center text-sm text-mut">—</p>;
  return (
    <div dir="ltr" className="flex h-44 items-end gap-3 overflow-x-auto pb-1">
      {items.map((it) => (
        <div key={it.label} className="flex h-full min-w-9 flex-1 flex-col justify-end">
          <div className="flex flex-1 items-end justify-center gap-1">
            {it.values.map((v, i) => (
              <div key={i} className="flex h-full w-full max-w-7 flex-col justify-end text-center">
                <span className="text-[10px] tabular-nums text-mut">{v || ""}</span>
                <div className="rounded-t-md" style={{ height: `${(v / max) * 85}%`, minHeight: v ? 3 : 0, background: colors[i] }} />
              </div>
            ))}
          </div>
          <span className="mt-1.5 truncate text-center text-[11px] text-mut">{it.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mut">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}
