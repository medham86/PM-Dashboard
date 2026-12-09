"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { STATUS_KEYS, statusKey } from "@/lib/labels";

/** Search-as-you-type + instant filters. Everything lives in the URL so links are shareable. */
export default function Filters({
  regions,
  subRegions,
  priorities,
}: {
  regions: string[];
  subRegions: string[];
  priorities: string[];
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const qParam = sp.get("q") ?? "";
  const regionParam = sp.get("region") ?? "";
  const subParam = sp.get("sub") ?? "";
  const priorityParam = sp.get("priority") ?? "";
  const statusParam = sp.get("status") ?? "";

  const activeCount =
    (qParam.trim() ? 1 : 0) +
    (regionParam ? 1 : 0) +
    (subParam ? 1 : 0) +
    (priorityParam ? 1 : 0) +
    (statusParam ? 1 : 0);
  const hasActive = activeCount > 0;

  useEffect(() => {
    setQ((prev) => {
      if (prev === qParam) return prev;
      return qParam;
    });
  }, [qParam]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function push(changes: Record<string, string>) {
    const p = new URLSearchParams(sp.toString());
    let changed = false;
    for (const [k, v] of Object.entries(changes)) {
      const cur = p.get(k) ?? "";
      if ((v ?? "") === cur) continue;
      changed = true;
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (!changed) return;
    p.delete("page");
    start(() => router.replace(`${pathname}?${p}`));
  }

  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed === qParam) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      push({ q: trimmed });
    }, 250);
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, qParam]);

  const clearAll = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const p = new URLSearchParams(sp.toString());
    p.delete("q");
    p.delete("region");
    p.delete("sub");
    p.delete("priority");
    p.delete("status");
    p.delete("page");
    setQ("");
    setAnnounce(t("filters_cleared"));
    start(() => router.replace(`${pathname}?${p}`));
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }, [sp, pathname, router, t, start]);

  function removeChip(key: "q" | "region" | "sub" | "priority" | "status") {
    if (key === "q") {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      setQ("");
      push({ q: "" });
      return;
    }
    if (key === "region") {
      push({ region: "", sub: "" });
      return;
    }
    push({ [key]: "" });
  }

  const chips: { key: "q" | "region" | "sub" | "priority" | "status"; label: string }[] = [];
  if (qParam.trim()) chips.push({ key: "q", label: `${t("chip_search")}: ${qParam.trim()}` });
  if (regionParam) chips.push({ key: "region", label: `${t("col_region")}: ${regionParam}` });
  if (subParam) chips.push({ key: "sub", label: `${t("col_sub")}: ${subParam}` });
  if (priorityParam) chips.push({ key: "priority", label: `${t("col_priority")}: ${priorityParam === "NONE" ? t("status_NONE") : priorityParam}` });
  if (statusParam) chips.push({ key: "status", label: `${t("col_status")}: ${statusParam === "NONE" ? t("status_NONE") : t(statusKey(statusParam as Parameters<typeof statusKey>[0]))}` });

  return (
    <div className={pending ? "opacity-70" : ""}>
      <div className="space-y-3">
        <div className="w-full">
          <input
            ref={searchRef}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (debounceRef.current) {
                  clearTimeout(debounceRef.current);
                  debounceRef.current = null;
                }
                setQ("");
                push({ q: "" });
              }
            }}
            placeholder={t("search_ph")}
            autoComplete="off"
            className="input h-9 w-full min-w-0"
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-mut">{t("col_region")}</span>
              <select className="select h-9 w-full min-w-0" value={regionParam} onChange={(e) => push({ region: e.target.value, sub: "" })}>
                <option value="">{t("all_regions")}</option>
                {regions.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-mut">{t("col_sub")}</span>
              <select className="select h-9 w-full min-w-0" value={subParam} onChange={(e) => push({ sub: e.target.value })}>
                <option value="">{t("all_subs")}</option>
                {subRegions.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-mut">{t("col_priority")}</span>
              <select className="select h-9 w-full min-w-0" value={priorityParam} onChange={(e) => push({ priority: e.target.value })}>
                <option value="">{t("all_priorities")}</option>
                {priorities.map((pr) => (
                  <option key={pr}>{pr}</option>
                ))}
                <option value="NONE">{t("status_NONE")}</option>
              </select>
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-mut">{t("col_status")}</span>
              <select className="select h-9 w-full min-w-0" value={statusParam} onChange={(e) => push({ status: e.target.value })}>
                <option value="">{t("all_statuses")}</option>
                {STATUS_KEYS.map((k) => (
                  <option key={k} value={k}>{t(statusKey(k))}</option>
                ))}
                <option value="NONE">{t("status_NONE")}</option>
              </select>
            </label>
          </div>
          {hasActive ? (
            <button type="button" className="btn btn-ghost h-9 shrink-0" onClick={clearAll} aria-label={t("clear_filters_n", { n: activeCount })}>
              <span aria-hidden="true" className="me-1">×</span>
              {t("clear_filters_n", { n: activeCount })}
            </button>
          ) : null}
        </div>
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
                onClick={() => removeChip(c.key)}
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
