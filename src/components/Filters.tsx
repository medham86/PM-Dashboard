"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { STATUS_KEYS, statusKey } from "@/lib/labels";

const field = "input min-w-0";
const fieldSelect = "select min-w-0";

/** Search-as-you-type + instant filters. Everything lives in the URL so links are shareable. */
export default function Filters({ regions }: { regions: string[] }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [pending, start] = useTransition();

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

  // debounce typing: 311 -> every site code starting with 311
  useEffect(() => {
    if (q.trim() === (sp.get("q") ?? "")) return;
    const id = setTimeout(() => push({ q: q.trim() }), 250);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`flex flex-wrap gap-2 ${pending ? "opacity-70" : ""}`}>
      <input
        type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")}
        autoComplete="off" autoFocus className={`${field} min-w-52 flex-1`}
      />
      <select className={fieldSelect} value={sp.get("region") ?? ""} onChange={(e) => push({ region: e.target.value })}>
        <option value="">{t("all_regions")}</option>
        {regions.map((r) => <option key={r}>{r}</option>)}
      </select>
      <select className={fieldSelect} value={sp.get("status") ?? ""} onChange={(e) => push({ status: e.target.value })}>
        <option value="">{t("all_statuses")}</option>
        {STATUS_KEYS.map((k) => <option key={k} value={k}>{t(statusKey(k))}</option>)}
        <option value="NONE">{t("status_NONE")}</option>
      </select>
    </div>
  );
}
