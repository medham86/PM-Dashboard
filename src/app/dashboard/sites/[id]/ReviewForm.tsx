"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateReview } from "../actions";
import { useT } from "@/lib/i18n/client";

export type ReviewInitial = {
  id: number;
  finalStatus: string | null;
  packageStatus: string | null;
  pmQi: number | null;
  nfmAuditor: string | null;
  pkgIssueDetails: string | null;
  nfmSnag: string | null;
};

export default function ReviewForm({ initial }: { initial: ReviewInitial }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const fd = new FormData(e.currentTarget);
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
      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink">{t("review_auditor")}</span>
        <input name="nfmAuditor" defaultValue={initial.nfmAuditor ?? ""} className="input w-full" maxLength={2000} />
      </label>
      <label className="block text-sm">
                  <span className="mb-1 flex items-center justify-between gap-2 font-semibold text-ink"><span>{t("review_issue")}</span><span className="text-xs font-normal text-mut">{(initial.pkgIssueDetails ?? "").length}/5000</span></span>
        <textarea name="pkgIssueDetails" defaultValue={initial.pkgIssueDetails ?? ""} rows={5} maxLength={5000} className="input w-full" style={{ height: "auto" }} />
      </label>
      <label className="block text-sm">
                  <span className="mb-1 flex items-center justify-between gap-2 font-semibold text-ink"><span>{t("review_snag")}</span><span className="text-xs font-normal text-mut">{(initial.nfmSnag ?? "").length}/5000</span></span>
        <textarea name="nfmSnag" defaultValue={initial.nfmSnag ?? ""} rows={6} maxLength={5000} className="input w-full" style={{ height: "auto" }} />
      </label>
      {err && <p className="rounded-md border border-late p-3 text-sm font-semibold text-late">{err}</p>}
      {msg && <p className="rounded-md border border-ok p-3 text-sm font-semibold text-ok">{msg}</p>}
      <button type="submit" disabled={pending} className="btn btn-primary disabled:opacity-60">{pending ? t("saving") : t("btn_save")}</button>
    </form>
  );
}
