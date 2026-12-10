"use client";

import { useState, useTransition } from "react";
import { updateWorkOrder } from "@/app/dashboard/sites/actions";
import { useT } from "@/lib/i18n/client";
import { STATUS_COLOR, STATUS_KEYS, statusKey } from "@/lib/labels";

type Props = { id: number; field: "finalStatus" | "packageStatus"; value: string | null; canEdit: boolean };

const pillBgOf = (field: Props["field"], v: string) => {
  if (!v) return "var(--pill-none)";
  if (field === "packageStatus") return v === "OK" ? "var(--pill-ok)" : "var(--pill-late)";
  if (v === "ACCEPTED") return "var(--pill-ok)";
  if (v === "REJECTED") return "var(--pill-late)";
  if (v === "PIPELINE_L1") return "var(--pill-run)";
  if (v === "PIPELINE_NFM") return "var(--pill-plan)";
  return "var(--pill-none)";
};

export default function EditableCell({ id, field, value, canEdit }: Props) {
  const t = useT();
  const [v, setV] = useState(value ?? "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const options = field === "finalStatus"
    ? STATUS_KEYS.map((k) => [k, t(statusKey(k))] as const)
    : ([["OK", "OK"], ["NOK", "NOK"]] as const);
  const label = (x: string) => (field === "finalStatus" && x ? t(statusKey(x as keyof typeof STATUS_COLOR)) : x || "-");

  if (!canEdit) {
    return v ? (
      <span className="badge" style={{ background: pillBgOf(field, v) }}>{label(v)}</span>
    ) : (
      <span className="text-muted">-</span>
    );
  }

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    const prev = v;
    setV(next);
    setErr("");
    start(async () => {
      try {
        const r = await updateWorkOrder(id, field, next);
        if (!r.ok) { setV(prev); setErr(r.message); }
      } catch {
        setV(prev);
        setErr(t("save_failed"));
      }
    });
  }

  return (
    <span className="inline-flex w-full max-w-[9.5rem] flex-col">
      <select
        value={v}
        onChange={onChange}
        disabled={pending}
        aria-label={field}
        title={v ? label(v) : "-"}
        className="badge w-full max-w-[9.5rem] cursor-pointer appearance-none border-0 ps-2 pe-6 text-start text-xs text-white disabled:opacity-60"
        style={{
          backgroundColor: pillBgOf(field, v),
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='9' height='9' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "right 0.35rem center",
          backgroundSize: "9px 9px",
        }}
      >
        <option value="" className="bg-card text-ink">-</option>
        {options.map(([val, text]) => (
          <option key={val} value={val} className="bg-card text-ink">{text}</option>
        ))}
      </select>
      {pending && <span className="text-[10px] text-muted">{t("saving")}</span>}
      {err && <span className="text-[10px]" style={{ color: "var(--late)" }}>{err}</span>}
    </span>
  );
}
