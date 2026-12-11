"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { STATUS_KEYS, statusKey } from "@/lib/labels";
import MultiSelect from "@/components/MultiSelect";

export type GeoNode = { region: string; subs: { name: string; count: number }[]; count: number };

type Props = {
  geo: GeoNode[];
  priorities: string[];
  onPendingChange?: (pending: boolean) => void;
};

export default function Filters({ geo, priorities, onPendingChange }: Props) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const geoPushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const qParam = sp.get("q") ?? "";
  const selectedRegions = useMemo(() => sp.getAll("region").map((s) => s.trim()).filter(Boolean).slice(0, 50), [sp]);
  const selectedSubsRaw = useMemo(() => sp.getAll("sub").map((s) => s.trim()).filter(Boolean).slice(0, 50), [sp]);

  const priorityParam = sp.get("priority") ?? "";
  const statusParam = sp.get("status") ?? "";

  useEffect(() => setQ((prev) => (prev === qParam ? prev : qParam)), [qParam]);

  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (geoPushTimer.current) clearTimeout(geoPushTimer.current);
    };
  }, []);

  const pushParams = useCallback((mutate: (p: URLSearchParams) => void, resetPage = true) => {
    const p = new URLSearchParams(sp.toString());
    mutate(p);
    if (resetPage) p.delete("page");
    onPendingChange?.(true);
    start(() => {
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    });
  }, [sp, pathname, router, start, onPendingChange]);

  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed === qParam) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      pushParams((p) => {
        if (trimmed) p.set("q", trimmed);
        else p.delete("q");
      });
    }, 250);
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [q, qParam, pushParams]);

  const scheduleGeoPush = useCallback((regions: string[], subs: string[]) => {
    if (geoPushTimer.current) clearTimeout(geoPushTimer.current);
    geoPushTimer.current = setTimeout(() => {
      geoPushTimer.current = null;
      pushParams((p) => {
        p.delete("region");
        p.delete("sub");
        for (const r of regions) p.append("region", r);
        for (const s of subs) p.append("sub", s);
      });
    }, 350);
  }, [pushParams]);

  const regionOptions = useMemo(() => geo.map((g) => ({ value: g.region, label: g.region, count: g.count })), [geo]);

  const subGroups = useMemo(() => {
    const allowedRegions = selectedRegions.length > 0 ? new Set(selectedRegions) : new Set(geo.map((g) => g.region));
    return geo
      .filter((g) => allowedRegions.has(g.region))
      .map((g) => ({
        label: g.region,
        options: g.subs.map((s) => ({ value: `${g.region}::${s.name}`, label: s.name, count: s.count })),
      }))
      .filter((g) => g.options.length > 0);
  }, [geo, selectedRegions]);

  const allowedSubValues = useMemo(() => new Set(subGroups.flatMap((g) => g.options.map((o) => o.value))), [subGroups]);
  const selectedSubs = useMemo(() => selectedSubsRaw.filter((v) => v.includes("::") && allowedSubValues.has(v)), [selectedSubsRaw, allowedSubValues]);

  function onRegionsChange(nextRegions: string[]) {
    const removed = new Set(selectedRegions.filter((r) => !nextRegions.includes(r)));
    const nextSubs = selectedSubs.filter((sv) => {
      if (!sv.includes("::")) return true;
      const r = sv.slice(0, sv.indexOf("::"));
      return !removed.has(r);
    });
    scheduleGeoPush(nextRegions, nextSubs);
  }

  function onSubsChange(nextSubs: string[]) {
    scheduleGeoPush(selectedRegions, nextSubs);
  }

  const clearAll = useCallback(() => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
    if (geoPushTimer.current) { clearTimeout(geoPushTimer.current); geoPushTimer.current = null; }
    pushParams((p) => {
      p.delete("q"); p.delete("region"); p.delete("sub"); p.delete("priority"); p.delete("status");
    });
    setQ("");
    setAnnounce(t("filters_cleared"));
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }, [pushParams, t]);

  const activeCount =
    (qParam.trim() ? 1 : 0) +
    selectedRegions.length +
    selectedSubs.length +
    (priorityParam ? 1 : 0) +
    (statusParam ? 1 : 0);
  const hasActive = activeCount > 0;

  const chips: { key: string; label: string; onRemove: () => void }[] = [];
  if (qParam.trim()) chips.push({ key: "q", label: `${t("chip_search")}: ${qParam.trim()}`, onRemove: () => { setQ(""); pushParams((p) => p.delete("q")); } });
  for (const r of selectedRegions) {
    chips.push({ key: `r:${r}`, label: `${t("col_region")}: ${r}`, onRemove: () => onRegionsChange(selectedRegions.filter((x) => x !== r)) });
  }
  for (const sv of selectedSubs) {
    const sep = sv.indexOf("::");
    const r = sv.slice(0, sep);
    const s = sv.slice(sep + 2);
    chips.push({ key: `s:${sv}`, label: `${t("col_sub")}: ${r} › ${s}`, onRemove: () => onSubsChange(selectedSubs.filter((x) => x !== sv)) });
  }
  if (priorityParam) chips.push({ key: "priority", label: `${t("col_priority")}: ${priorityParam === "NONE" ? t("status_NONE") : priorityParam}`, onRemove: () => pushParams((p) => p.delete("priority")) });
  if (statusParam) chips.push({ key: "status", label: `${t("col_status")}: ${statusParam === "NONE" ? t("status_NONE") : t(statusKey(statusParam as Parameters<typeof statusKey>[0]))}`, onRemove: () => pushParams((p) => p.delete("status")) });

  return (
    <div className="relative">
      {pending ? (
        <div className="pointer-events-none absolute inset-x-0 -top-1 h-0.5 overflow-hidden rounded bg-line">
          <div className="h-full w-1/3 animate-pulse bg-acc" />
        </div>
      ) : null}
      <div className="space-y-3">
        <div className="w-full">
          <input
            ref={searchRef}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") { setQ(""); pushParams((p) => p.delete("q")); }
            }}
            placeholder={t("search_ph")}
            aria-label={t("search_ph")}
            autoComplete="off"
            className="input h-9 w-full min-w-0"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
            <MultiSelect
              label={t("col_region")}
              allLabel={t("all_regions")}
              selected={selectedRegions}
              options={regionOptions}
              onChange={onRegionsChange}
              buttonAriaLabel={t("col_region")}
              searchPlaceholder={t("ms_search")}
            />
            <MultiSelect
              label={t("col_sub")}
              allLabel={t("all_subs")}
              selected={selectedSubs}
              groups={subGroups}
              onChange={onSubsChange}
              buttonAriaLabel={t("col_sub")}
              searchPlaceholder={t("ms_search")}
            />
            <select
              className="select h-9 w-full min-w-0"
              value={priorityParam}
              onChange={(e) => pushParams((p) => { if (e.target.value) p.set("priority", e.target.value); else p.delete("priority"); })}
              aria-label={t("col_priority")}
            >
              <option value="">{t("all_priorities")}</option>
              {priorities.map((pr) => (<option key={pr} value={pr}>{pr}</option>))}
              <option value="NONE">{t("status_NONE")}</option>
            </select>
            <select
              className="select h-9 w-full min-w-0"
              value={statusParam}
              onChange={(e) => pushParams((p) => { if (e.target.value) p.set("status", e.target.value); else p.delete("status"); })}
              aria-label={t("col_status")}
            >
              <option value="">{t("all_statuses")}</option>
              {STATUS_KEYS.map((k) => (<option key={k} value={k}>{t(statusKey(k))}</option>))}
              <option value="NONE">{t("status_NONE")}</option>
            </select>
          </div>
          {hasActive ? (
            <button type="button" className="btn btn-ghost h-9 shrink-0" onClick={clearAll} aria-label={t("clear_filters_n", { n: activeCount })}>
              <span aria-hidden="true" className="me-1">−</span>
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
              <button type="button" className="text-mut hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc" aria-label={`${t("clear_filters")}: ${c.label}`} onClick={c.onRemove}>−</button>
            </span>
          ))}
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announce}</p>
    </div>
  );
}
