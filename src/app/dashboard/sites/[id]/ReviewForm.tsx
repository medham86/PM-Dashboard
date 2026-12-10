"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateReview } from "../actions";
import { useT } from "@/lib/i18n/client";
import { splitAuditors } from "@/lib/auditors";

export type ReviewInitial = {
  id: number;
  finalStatus: string | null;
  packageStatus: string | null;
  pmQi: number | null;
  nfmAuditor: string | null;
  pkgIssueDetails: string | null;
  nfmSnag: string | null;
};

export default function ReviewForm({
  initial,
  availableAuditors,
  legacyAuditors,
  myAuditorName,
  isAdmin,
}: {
  initial: ReviewInitial;
  availableAuditors: { id: number; name: string }[];
  legacyAuditors: string[];
  myAuditorName: string | null;
  isAdmin: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [selected, setSelected] = useState<string[]>(() => splitAuditors(initial.nfmAuditor));
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const allOptions = useMemo(() => {
    const names = availableAuditors.map((a) => a.name);
    // include legacy in options for display
    for (const l of legacyAuditors) if (!names.includes(l)) names.push(l);
    return names.sort((a, b) => a.localeCompare(b));
  }, [availableAuditors, legacyAuditors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("en-US");
    return allOptions.filter((n) => !selected.includes(n) && (q ? n.toLocaleLowerCase("en-US").includes(q) : true));
  }, [allOptions, selected, query]);

  function addName(name: string) {
    if (!name || selected.includes(name)) return;
    setSelected((s) => [...s, name]);
    setQuery("");
  }
  function removeName(name: string) {
    setSelected((s) => s.filter((x) => x !== name));
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const fd = new FormData(e.currentTarget);
    // override nfmAuditor with joined selected
    fd.set("nfmAuditor", selected.join("\n"));
    start(async () => {
      const res = await updateReview(initial.id, fd);
      if (!res.ok) {
        setErr(res.message);
        return;
      }
      setMsg(t("review_saved"));
      router.refresh();
    });
  }

  const qi = initial.pmQi != null ? String(initial.pmQi) : "";

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-ink">{t("col_pkg")}</span>
          <select name="packageStatus" defaultValue={initial.packageStatus ?? ""} className="input w-full">
            <option value="">—</option>
            <option value="OK">OK</option>
            <option value="NOK">NOK</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-ink">{t("col_status")}</span>
          <select name="finalStatus" defaultValue={initial.finalStatus ?? ""} className="input w-full">
            <option value="">—</option>
            <option value="ACCEPTED">{t("status_ACCEPTED")}</option>
            <option value="REJECTED">{t("status_REJECTED")}</option>
            <option value="PIPELINE_L1">{t("status_PIPELINE_L1")}</option>
            <option value="PIPELINE_NFM">{t("status_PIPELINE_NFM")}</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink">{t("col_pmqi")}</span>
        <input name="pmQi" type="number" min={0} max={100} step={0.1} defaultValue={qi} className="input w-full max-w-xs" placeholder="0-100" />
      </label>

      <div className="block text-sm">
        <span className="mb-1 block font-semibold text-ink">{t("review_auditor")}</span>
        <div className="mb-2 flex flex-wrap gap-2">
          {selected.map((name) => {
            const isLegacy = legacyAuditors.includes(name);
            return (
              <span key={name} className="inline-flex items-center gap-1 rounded-md border border-line bg-bg px-2 py-1 text-sm" dir="auto">
                {name}{isLegacy && <span className="text-xs text-mut">{t("aud_not_in_list")}</span>}
                <button type="button" aria-label="Remove" className="font-bold text-mut hover:text-ink" onClick={() => removeName(name)}>×</button>
              </span>
            );
          })}
        </div>
        {myAuditorName && !selected.includes(myAuditorName) && (
          <button type="button" className="mb-2 text-sm font-semibold text-acc underline" onClick={() => addName(myAuditorName)}>{t("aud_add_me")}</button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input w-full max-w-xs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (filtered[0]) addName(filtered[0]);
              } else if (e.key === "Backspace" && !query && selected.length) {
                removeName(selected[selected.length - 1]);
              }
            }}
            placeholder={t("aud_pick_hint")}
            dir="auto"
          />
        </div>
        {filtered.length > 0 && query && (
          <ul className="mt-1 max-h-40 overflow-auto rounded-md border border-line bg-card text-sm shadow-sm">
            {filtered.slice(0, 30).map((n) => (
              <li key={n}>
                <button type="button" className="w-full px-3 py-2 text-start hover:bg-bg" dir="auto" onClick={() => addName(n)}>{n}</button>
              </li>
            ))}
          </ul>
        )}
        {allOptions.length === 0 && (
          <p className="mt-2 text-sm text-mut">{isAdmin ? t("aud_empty_admin") : t("aud_empty_other")}</p>
        )}
      </div>

      <label className="block text-sm">
        <span className="mb-1 flex items-center justify-between gap-2 font-semibold text-ink"><span>{t("review_issue")}</span><span className="text-xs font-normal text-muted">{(initial.pkgIssueDetails ?? "").length}/5000</span></span>
        <textarea name="pkgIssueDetails" defaultValue={initial.pkgIssueDetails ?? ""} rows={5} maxLength={5000} className="input w-full font-[inherit] leading-[1.7]" style={{ height: "auto", minHeight: "9rem", resize: "vertical" }} />
        <span className="mt-1 block text-xs text-muted">{t("rn_item_count", { n: (initial.pkgIssueDetails ?? "").split(/\r?\n/).filter((l) => l.trim()).length })}</span>
      </label>
      <label className="block text-sm">
        <span className="mb-1 flex items-center justify-between gap-2 font-semibold text-ink"><span>{t("review_snag")}</span><span className="text-xs font-normal text-muted">{(initial.nfmSnag ?? "").length}/5000</span></span>
        <textarea name="nfmSnag" defaultValue={initial.nfmSnag ?? ""} rows={6} maxLength={5000} className="input w-full font-[inherit] leading-[1.7]" style={{ height: "auto", minHeight: "9rem", resize: "vertical" }} />
        <span className="mt-1 block text-xs text-muted">{t("rn_item_count", { n: (initial.nfmSnag ?? "").split(/\r?\n/).filter((l) => l.trim()).length })}</span>
      </label>
      {err && <p className="rounded-md border border-late p-3 text-sm font-semibold text-late">{err}</p>}
      {msg && <p className="rounded-md border border-ok p-3 text-sm font-semibold text-ok">{msg}</p>}
      <button type="submit" disabled={pending} className="btn btn-primary disabled:opacity-60">{pending ? t("saving") : t("btn_save")}</button>
    </form>
  );
}
