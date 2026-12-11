"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";

export default function SiteTabs({ id, tab }: { id: number; tab: "review" | "details" }) {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();

  function setTab(next: "review" | "details") {
    const params = new URLSearchParams(sp.toString());
    params.set("tab", next);
    router.replace(`/dashboard/sites/${id}?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="flex gap-2 border-b border-line">
      <button type="button" onClick={() => setTab("review")} className={`px-3 py-2 text-sm font-semibold ${tab === "review" ? "border-b-2 border-acc text-acc" : "text-muted hover:text-ink"}`}>
        {t("tab_review")}
      </button>
      <button type="button" onClick={() => setTab("details")} className={`px-3 py-2 text-sm font-semibold ${tab === "details" ? "border-b-2 border-acc text-acc" : "text-muted hover:text-ink"}`}>
        {t("tab_details")}
      </button>
    </div>
  );
}
