export interface TLEvent { kind: "done" | "planned" | "suggested"; date: Date; color?: string; title: string }

interface Props {
  events: TLEvent[];
  today: Date;
  locale: string;
  labels: { done: string; planned: string; suggested: string; today: string };
}

const DAY = 86400000;
const LANES = { planned: 60, done: 112, suggested: 164 } as const;

/** Server-rendered SVG: three lanes (planned / done / suggested) on one time axis. Forced LTR so time reads left to right. */
export default function Timeline({ events, today, locale, labels }: Props) {
  const W = 900, H = 232, L = 104, R = 28, axisY = 202;
  const times = [...events.map((e) => +e.date), +today];
  const min = Math.min(...times) - 25 * DAY;
  const max = Math.max(...times) + 25 * DAY;
  const x = (d: Date | number) => L + ((+d - min) / (max - min)) * (W - L - R);

  const fTick = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });
  const fDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });

  const spanMonths = (max - min) / (30.44 * DAY);
  const step = spanMonths > 40 ? 6 : spanMonths > 16 ? 3 : 1;
  const ticks: Date[] = [];
  const m0 = new Date(min);
  for (let c = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + 1, 1)); +c <= max; c = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + step, 1))) ticks.push(c);

  // alternate label height when markers sit close together
  const placed = (["planned", "done", "suggested"] as const).flatMap((kind) => {
    let lastX = -999, flip = false;
    return events.filter((e) => e.kind === kind).sort((a, b) => +a.date - +b.date).map((e) => {
      const cx = x(e.date);
      flip = cx - lastX < 46 ? !flip : false;
      lastX = cx;
      return { e, cx, flip };
    });
  });

  const tx = x(today);
  return (
    <div dir="ltr" className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[680px] w-full" role="img" aria-label="PM timeline">
        {(["planned", "done", "suggested"] as const).map((k) => (
          <g key={k}>
            <text x={8} y={LANES[k] + 4} fontSize="12" fontWeight="600" style={{ fill: "var(--mut)" }}>{labels[k]}</text>
            <line x1={L} x2={W - R} y1={LANES[k]} y2={LANES[k]} strokeWidth="1" strokeDasharray="2 4" style={{ stroke: "var(--line)" }} />
          </g>
        ))}

        <line x1={L} x2={W - R} y1={axisY} y2={axisY} style={{ stroke: "var(--line)" }} />
        {ticks.map((t) => (
          <g key={+t}>
            <line x1={x(t)} x2={x(t)} y1={axisY} y2={axisY + 5} style={{ stroke: "var(--line)" }} />
            <text x={x(t)} y={axisY + 19} fontSize="11" textAnchor="middle" style={{ fill: "var(--mut)" }}>{fTick.format(t)}</text>
          </g>
        ))}

        <line x1={tx} x2={tx} y1={30} y2={axisY} strokeWidth="1.5" strokeDasharray="4 3" style={{ stroke: "var(--acc)" }} />
        <text x={tx} y={22} fontSize="11" fontWeight="700" textAnchor="middle" style={{ fill: "var(--acc)" }}>{labels.today}</text>

        {placed.map(({ e, cx, flip }, i) => {
          const cy = LANES[e.kind];
          const label = e.kind === "planned" ? fTick.format(e.date) : fDay.format(e.date);
          return (
            <g key={i}>
              <title>{`${e.title} · ${e.date.toISOString().slice(0, 10)}`}</title>
              {e.kind === "done" && <circle cx={cx} cy={cy} r={8} strokeWidth="2.5" style={{ fill: e.color ?? "var(--none)", stroke: "var(--card)" }} />}
              {e.kind === "planned" && <circle cx={cx} cy={cy} r={7} strokeWidth="2.5" style={{ fill: "var(--card)", stroke: "var(--acc)" }} />}
              {e.kind === "suggested" && <path d={`M${cx} ${cy - 9}L${cx + 9} ${cy}L${cx} ${cy + 9}L${cx - 9} ${cy}Z`} strokeWidth="2" strokeDasharray="3 2" style={{ fill: "var(--card)", stroke: "var(--plan)" }} />}
              <text x={cx} y={cy + (flip ? 34 : 22)} fontSize="10.5" textAnchor="middle" style={{ fill: "var(--mut)" }}>{label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
