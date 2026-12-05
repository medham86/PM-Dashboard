"use client";

import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n/client";

export interface RegionTree {
  region: string;
  subs: string[];
}

interface Props {
  regions: RegionTree[];
  initial: { region: string; whole: boolean; subs: string[] }[];
  role: string;
  disabled?: boolean;
  onChange: (json: string) => void;
}

export default function RegionPicker({ regions, initial, role, disabled, onChange }: Props) {
  const t = useT();
  const initMap = useMemo(() => {
    const m = new Map<string, { whole: boolean; subs: Set<string> }>();
    for (const it of initial) {
      m.set(it.region, { whole: it.whole, subs: new Set(it.subs) });
    }
    return m;
  }, [initial]);

  const [state, setState] = useState<Map<string, { whole: boolean; subs: Set<string> }>>(initMap);

  function emit(next: Map<string, { whole: boolean; subs: Set<string> }>) {
    const arr: { region: string; whole: boolean; subs: string[] }[] = [];
    for (const r of regions) {
      const v = next.get(r.region);
      if (!v) continue;
      if (v.whole) arr.push({ region: r.region, whole: true, subs: [] });
      else if (v.subs.size > 0) arr.push({ region: r.region, whole: false, subs: [...v.subs] });
    }
    onChange(JSON.stringify(arr));
  }

  function toggleWhole(region: string) {
    const next = new Map(state);
    const cur = next.get(region) ?? { whole: false, subs: new Set<string>() };
    if (cur.whole) {
      next.delete(region);
    } else {
      next.set(region, { whole: true, subs: new Set<string>() });
    }
    setState(next);
    emit(next);
  }

  function toggleSub(region: string, sub: string) {
    const next = new Map(state);
    const cur = next.get(region);
    if (cur?.whole) return; // whole blocks subs
    const subs = new Set(cur?.subs ?? []);
    if (subs.has(sub)) subs.delete(sub);
    else subs.add(sub);
    if (subs.size === 0) next.delete(region);
    else next.set(region, { whole: false, subs });
    setState(next);
    emit(next);
  }

  if (role === "admin" || role === "supervisor") {
    return <p className="text-sm text-mut">{t("users_regions_admin_note")}</p>;
  }

  const hasAny = [...state.values()].some((v) => v.whole || v.subs.size > 0);

  return (
    <div className="space-y-3">
      {!hasAny && <p className="rounded-md border border-plan p-2 text-sm text-plan">{t("users_regions_warn")}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {regions.map((r) => {
          const cur = state.get(r.region);
          const whole = cur?.whole ?? false;
          return (
            <div key={r.region} className="rounded-md border border-line bg-bg/40 p-3">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={whole}
                  disabled={disabled}
                  onChange={() => toggleWhole(r.region)}
                />
                {r.region}
              </label>
              <div className="ms-5 mt-2 space-y-1">
                <label className="flex items-center gap-2 text-sm text-mut">
                  <input type="checkbox" checked={whole} disabled={disabled} onChange={() => toggleWhole(r.region)} />
                  {t("users_whole_region")}
                </label>
                {!whole &&
                  r.subs.map((sub) => (
                    <label key={sub} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={cur?.subs.has(sub) ?? false}
                        disabled={disabled}
                        onChange={() => toggleSub(r.region, sub)}
                      />
                      {sub}
                    </label>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
