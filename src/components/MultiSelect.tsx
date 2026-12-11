"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/lib/i18n/client";

export type MultiSelectOption = { value: string; label: string; count?: number; disabled?: boolean };
export type MultiSelectGroup = { label: string; options: MultiSelectOption[] };

type Props = {
  label: string;
  allLabel: string;
  selected: string[];
  groups?: MultiSelectGroup[];
  options?: MultiSelectOption[];
  onChange: (next: string[]) => void;
  searchPlaceholder?: string;
  className?: string;
  buttonAriaLabel?: string;
};

type PanelPos = { top: number; left: number; width: number; flipUp: boolean };

export default function MultiSelect({
  label,
  allLabel,
  selected,
  groups,
  options,
  onChange,
  searchPlaceholder,
  className,
  buttonAriaLabel,
}: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PanelPos>({ top: 0, left: 0, width: 288, flipUp: false });
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const recomputePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const margin = 8;
    const panelMaxH = Math.min(320, window.innerHeight - margin * 2);
    const spaceBelow = window.innerHeight - r.bottom - margin;
    const flipUp = spaceBelow < 200 && r.top > spaceBelow;
    const width = Math.max(r.width, 256);
    let left = r.left;
    if (left + width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - margin - width);
    if (left < margin) left = margin;
    const top = flipUp ? Math.max(margin, r.top - margin) : r.bottom + 4;
    setPos({ top, left, width, flipUp });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    recomputePos();
  }, [open, recomputePos]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => recomputePos();
    const onResize = () => recomputePos();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, recomputePos]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current && rootRef.current.contains(target)) return;
      if (panelRef.current && panelRef.current.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const flat = useMemo(() => {
    const arr: MultiSelectOption[] = [];
    if (groups) for (const g of groups) for (const o of g.options) arr.push(o);
    if (options) for (const o of options) arr.push(o);
    return arr;
  }, [groups, options]);

  const filteredGroups = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!groups) return null;
    if (!qq) return groups;
    return groups
      .map((g) => ({
        ...g,
        options: g.options.filter((o) => o.label.toLowerCase().includes(qq) || o.value.toLowerCase().includes(qq)),
      }))
      .filter((g) => g.options.length > 0);
  }, [groups, q]);

  const filteredOptions = useMemo(() => {
    if (!options) return null;
    const qq = q.trim().toLowerCase();
    if (!qq) return options;
    return options.filter((o) => o.label.toLowerCase().includes(qq) || o.value.toLowerCase().includes(qq));
  }, [options, q]);

  const selSet = useMemo(() => new Set(selected), [selected]);
  const visibleValues = useMemo(() => {
    const vals: string[] = [];
    if (filteredGroups) for (const g of filteredGroups) for (const o of g.options) vals.push(o.value);
    if (filteredOptions) for (const o of filteredOptions) vals.push(o.value);
    return vals;
  }, [filteredGroups, filteredOptions]);

  function toggle(v: string) {
    if (selSet.has(v)) onChange(selected.filter((x) => x !== v));
    else onChange([...selected, v]);
  }

  function selectAllVisible() {
    const next = new Set(selected);
    for (const v of visibleValues) next.add(v);
    onChange([...next]);
  }
  function clearVisible() {
    const vis = new Set(visibleValues);
    onChange(selected.filter((x) => !vis.has(x)));
  }

  const count = selected.length;
  const btnText = count === 0 ? allLabel : count === 1 ? (flat.find((f) => f.value === selected[0])?.label ?? selected[0]) : t("ms_n_selected", { n: count });

  const panel = open && mounted ? (
    <>
      <div className="fixed inset-0 z-[60] bg-black/30 sm:hidden" aria-hidden="true" onClick={() => setOpen(false)} />
      <div
        ref={panelRef}
        className="fixed z-[70] rounded-md border border-line bg-card text-ink shadow-md sm:rounded-md"
        style={{
          top: pos.flipUp ? undefined : pos.top,
          bottom: pos.flipUp ? window.innerHeight - pos.top : undefined,
          left: pos.left,
          width: typeof window !== "undefined" && window.innerWidth < 640 ? "calc(100vw - 1rem)" : pos.width,
          maxWidth: "calc(100vw - 1rem)",
          maxHeight: typeof window !== "undefined" && window.innerWidth < 640 ? "70vh" : "min(320px, calc(100vh - 1rem))",
        }}
        role="listbox"
        aria-multiselectable="true"
        aria-label={label}
      >
        <div className="flex max-h-[inherit] flex-col">
          {flat.length > 8 ? (
            <div className="border-b border-line p-2">
              <input
                className="input h-9 w-full min-w-0"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={searchPlaceholder ?? t("ms_search")}
                aria-label={searchPlaceholder ?? t("ms_search")}
              />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 border-b border-line px-2 py-2 text-xs">
            <button type="button" className="font-semibold text-acc hover:underline" onClick={selectAllVisible}>
              {t("ms_select_all")}
            </button>
            <button type="button" className="font-semibold text-muted hover:text-ink" onClick={clearVisible}>
              {t("ms_clear")}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-1">
            {filteredGroups
              ? filteredGroups.map((g) => (
                  <div key={g.label} className="mb-1">
                    <div className="px-2 py-1 text-xs font-semibold text-muted">{g.label}</div>
                    {g.options.map((o) => (
                      <label
                        key={o.value}
                        className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-bg focus-within:bg-bg"
                        role="option"
                        aria-selected={selSet.has(o.value)}
                      >
                        <input type="checkbox" checked={selSet.has(o.value)} onChange={() => toggle(o.value)} className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate" dir="auto">
                          {o.label}
                        </span>
                        {o.count != null ? <span className="shrink-0 text-xs text-muted tabular-nums">{o.count}</span> : null}
                      </label>
                    ))}
                  </div>
                ))
              : null}
            {filteredOptions
              ? filteredOptions.map((o) => (
                  <label
                    key={o.value}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-bg focus-within:bg-bg"
                    role="option"
                    aria-selected={selSet.has(o.value)}
                  >
                    <input type="checkbox" checked={selSet.has(o.value)} onChange={() => toggle(o.value)} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate" dir="auto">
                      {o.label}
                    </span>
                    {o.count != null ? <span className="shrink-0 text-xs text-muted tabular-nums">{o.count}</span> : null}
                  </label>
                ))
              : null}
            {visibleValues.length === 0 ? <div className="px-2 py-2 text-sm text-muted">{t("ms_no_matches")}</div> : null}
          </div>
        </div>
      </div>
    </>
  ) : null;

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className ?? ""}`}>
      <button
        ref={btnRef}
        type="button"
        className="select h-9 w-full min-w-0 text-start"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={buttonAriaLabel ?? label}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="block truncate pe-4">{btnText}</span>
      </button>
      {mounted ? createPortal(panel, document.body) : null}
    </div>
  );
}
