"use client";

import { useCallback, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";

export default function DueFilters({ regions }: { regions: string[] }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");

  const regionParam = sp.get("region") ?? "";
  const stateParam = sp.get("state") ?? "attention";
  const activeCount = (regionParam ? 1 : 0) + (stateParam !== "attention" ? 1 : 0);
  const hasActive = activeCount > 0;

  function push(k: string, v: string) {
    const p = new URLSearchParams(sp.toString());
    if (v && !(k === "state" && v === "attention")) p.set(k, v);
    else p.delete(k);
    p.delete("page");
    start(() => router.replace(`${pathname}?${p}`));
  }

  const clearAll = useCallback(() => {
    const p = new URLSearchParams(sp.toString());
    p.delete("region");
    p.delete("state");
    p.delete("page");
    setAnnounce(t("filters_cleared"));
    start(() => router.replace(`${pathname}?${p}`));
  }, [sp, pathname, router, t, start]);

  const chips: { key: "region" | "state"; label: string }[] = [];
  if (regionParam) chips.push({ key: "region", label: `${t("col_region")}: ${regionParam}` });
  if (stateParam !== "attention") {
    const stateLabel =
      stateParam === "overdue"
        ? t("h_state_overdue")
        : stateParam === "soon"
          ? t("h_state_soon")
          : stateParam === "ok"
            ? t("h_state_ok")
            : t("due_k_none");
    chips.push({ key: "state", label: `${t("due_state")}: ${stateLabel}` });
  }

  return (
    <div className={pending ? "opacity-70" : ""}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-0">
          <span className="mb-1 block text-xs text-mut">{t("col_region")}</span>
          <select className="select h-9 w-full min-w-0" value={regionParam} onChange={(e) => push("region", e.target.value)}>
            <option value="">{t("all_regions")}</option>
            {regions.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs text-mut">{t("due_state")}</span>
          <select className="select h-9 w-full min-w-0" value={stateParam} onChange={(e) => push("state", e.target.value)}>
            <option value="attention">{t("due_f_attention")}</option>
            <option value="overdue">{t("h_state_overdue")}</option>
            <option value="soon">{t("h_state_soon")}</option>
            <option value="ok">{t("h_state_ok")}</option>
            <option value="none">{t("due_k_none")}</option>
          </select>
        </label>
        {hasActive ? (
          <button type="button" className="btn btn-ghost h-9 shrink-0" onClick={clearAll} aria-label={t("clear_filters_n", { n: activeCount })}>
            <span aria-hidden="true" className="me-1">×</span>
            {t("clear_filters_n", { n: activeCount })}
          </button>
        ) : null}
      </div>
      {chips.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2" aria-label={t("clear_filters")}>
          {chips.map((c) => (
            <span key={c.key} className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-1 text-xs text-ink">
              <span>{c.label}</span>
              <button
                type="button"
                className="text-mut hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
                aria-label={`${t("clear_filters")}: ${c.label}`}
                onClick={() => {
                  if (c.key === "region") push("region", "");
                  else push("state", "attention");
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announce}</p>
    </div>
  );
}
