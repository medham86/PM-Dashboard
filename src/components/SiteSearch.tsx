"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

interface Item { code: string; region: string; sub: string }

export default function SiteSearch({ initial }: { initial: string }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loaded, setLoaded] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (!open || !term) { setItems([]); return; }
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/sites/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (!r.ok) {
          setItems([]);
          setLoaded(true);
          setActive(-1);
          return;
        }
        const data = (await r.json()) as Item[];
        setItems(Array.isArray(data) ? data : []);
        setActive(-1);
        setLoaded(true);
      } catch {
        setItems([]);
        setLoaded(false);
        setActive(-1);
      }
    }, 180);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function go(code: string) {
    if (!code) return;
    setOpen(false);
    setQ(code);
    router.push(`/dashboard/history?code=${encodeURIComponent(code)}`);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(items[active]?.code ?? items[0]?.code ?? q.trim()); }
    else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div ref={box} className="relative max-w-xl">
      <input
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setLoaded(false); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        placeholder={t("hist_search_ph")} autoComplete="off" autoFocus dir="ltr"
        role="combobox" aria-expanded={open} aria-controls="site-suggestions"
        className="input w-full max-w-xl text-sm shadow-sm"
      />
      {open && q.trim() && (
        <ul id="site-suggestions" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-md border border-line bg-card shadow-md">
          {items.map((it, i) => (
            <li key={it.code} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(it.code)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm ${i === active ? "bg-bg" : "hover:bg-bg"}`}>
                <b className="text-acc">{it.code}</b>
                <span className="text-mut">{it.region} · {it.sub}</span>
              </button>
            </li>
          ))}
          {loaded && !items.length && <li className="px-3 py-2 text-sm text-mut">{t("hist_no_suggestions")}</li>}
        </ul>
      )}
    </div>
  );
}
