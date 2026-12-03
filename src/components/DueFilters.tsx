"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";

const field = "rounded-xl border border-line bg-card px-3 py-2 text-sm";

export default function DueFilters({ regions }: { regions: string[] }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();

  function push(k: string, v: string) {
    const p = new URLSearchParams(sp.toString());
    v ? p.set(k, v) : p.delete(k);
    p.delete("page");
    start(() => router.replace(`${pathname}?${p}`));
  }

  return (
    <div className={`flex flex-wrap gap-2 ${pending ? "opacity-70" : ""}`}>
      <select className={field} value={sp.get("region") ?? ""} onChange={(e) => push("region", e.target.value)}>
        <option value="">{t("all_regions")}</option>
        {regions.map((r) => <option key={r}>{r}</option>)}
      </select>
      <select className={field} value={sp.get("state") ?? "attention"} onChange={(e) => push("state", e.target.value)}>
        <option value="attention">{t("due_f_attention")}</option>
        <option value="overdue">{t("h_state_overdue")}</option>
        <option value="soon">{t("h_state_soon")}</option>
        <option value="ok">{t("h_state_ok")}</option>
        <option value="none">{t("due_k_none")}</option>
      </select>
    </div>
  );
}
