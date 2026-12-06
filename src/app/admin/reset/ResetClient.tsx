"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import { analyzeReset, executeReset, type ResetAnalyzeState, type ResetExecuteState } from "./actions";

const initialAnalyze: ResetAnalyzeState = { status: "idle" };
const initialExecute: ResetExecuteState = { status: "idle" };

export default function ResetClient() {
  const t = useT();
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<"A" | "B">("A");
  const [fy, setFy] = useState("FY26-27");
  const [file, setFile] = useState<File | null>(null);
  const [deleteOrphanSites, setDeleteOrphanSites] = useState(false);
  const [analyzeState, setAnalyzeState] = useState<ResetAnalyzeState>(initialAnalyze);
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [executeState, setExecuteState] = useState<ResetExecuteState>(initialExecute);
  const [pending, startTransition] = useTransition();

  const expectedPhrase = useMemo(() => (mode === "A" ? `REPLACE ${fy}` : "DELETE ALL"), [mode, fy]);

  function onAnalyze() {
    if (!file) return;
    const fd = new FormData();
    fd.set("mode", mode);
    fd.set("fy", fy);
    fd.set("file", file);
    if (deleteOrphanSites) fd.set("deleteOrphanSites", "on");
    startTransition(async () => {
      const res = await analyzeReset(initialAnalyze, fd);
      setAnalyzeState(res);
      if (res.status === "ready") setStep(2);
    });
  }

  async function onDownloadBackup() {
    if (!analyzeState.summary || !fy) return;
    const url = `/api/backup?mode=${mode}&fy=${encodeURIComponent(fy)}`;
    try {
      const resp = await fetch(url, { method: "GET" });
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        alert(j?.message || `Backup failed (${resp.status})`);
        return;
      }
      const blob = await resp.blob();
      const a = document.createElement("a");
      const objUrl = URL.createObjectURL(blob);
      a.href = objUrl;
      a.download = `pm-backup-${mode === "B" ? "wipe-all" : "replace"}-${fy}.json.gz`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      setBackupDownloaded(true);
    } catch (e) {
      console.error(e);
      alert("Backup download failed");
    }
  }

  function onExecute() {
    if (!file) return;
    const fd = new FormData();
    fd.set("mode", mode);
    fd.set("fy", fy);
    fd.set("file", file);
    fd.set("confirmPhrase", confirmPhrase);
    fd.set("backupDownloaded", backupDownloaded ? "true" : "false");
    if (deleteOrphanSites) fd.set("deleteOrphanSites", "on");
    startTransition(async () => {
      const res = await executeReset(initialExecute, fd);
      setExecuteState(res);
    });
  }

  const inputCls = "input";
  const dangerBorder = "border-[var(--late)]";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 text-sm">
        <span className={`rounded-md px-3 py-1 ${step >= 1 ? "bg-acc text-white" : "bg-bg text-mut"}`}>1 {t("reset_step1")}</span>
        <span className={`rounded-md px-3 py-1 ${step >= 2 ? "bg-acc text-white" : "bg-bg text-mut"}`}>2 {t("reset_step2")}</span>
        <span className={`rounded-md px-3 py-1 ${step >= 3 ? "bg-acc text-white" : "bg-bg text-mut"}`}>3 {t("reset_step3")}</span>
        <span className={`rounded-md px-3 py-1 ${step >= 4 ? "bg-acc text-white" : "bg-bg text-mut"}`}>4 {t("reset_step4")}</span>
      </div>

      {/* Step 1 */}
      <section className={`rounded-lg border ${dangerBorder} bg-card p-4 shadow-sm space-y-4`}>
        <h2 className="text-lg font-bold text-late">{t("reset_step1")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-sm font-semibold">{t("reset_mode")}</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="reset-mode" checked={mode === "A"} onChange={() => setMode("A")} className="mt-1" />
              <span>
                <b>{t("reset_mode_a")}</b>
                <span className="block text-xs text-mut">{t("reset_mode_a_help")}</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="reset-mode" checked={mode === "B"} onChange={() => setMode("B")} className="mt-1" />
              <span>
                <b>{t("reset_mode_b")}</b>
                <span className="block text-xs text-mut">{t("reset_mode_b_help")}</span>
              </span>
            </label>
          </div>
          <div className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block text-mut">{t("reset_fy")}</span>
              <input value={fy} onChange={(e) => setFy(e.target.value)} className={`${inputCls} w-40`} dir="ltr" placeholder={t("reset_fy_ph")} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-mut">{t("reset_file")}</span>
              <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={`${inputCls} w-full`} />
            </label>
            {mode === "A" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={deleteOrphanSites} onChange={(e) => setDeleteOrphanSites(e.target.checked)} />
                {t("reset_delete_orphans")}
              </label>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={pending || !file}
          className="btn btn-primary disabled:opacity-50"
        >
          {pending ? t("reset_analyzing") : t("reset_analyze")}
        </button>
        {analyzeState.status === "error" && <p className="text-sm font-semibold text-late">{analyzeState.message}</p>}
        {analyzeState.status === "blocked" && <p className="text-sm font-semibold text-late">{analyzeState.message}</p>}
      </section>

      {/* Step 2 */}
      {analyzeState.status === "ready" && analyzeState.summary && (
        <section className={`rounded-lg border ${dangerBorder} bg-card p-4 shadow-sm space-y-3`}>
          <h2 className="text-lg font-bold">{t("reset_plan_title")}</h2>
          <p className="text-sm">
            {t("reset_plan_rows", {
              total: analyzeState.summary.totalRows,
              valid: analyzeState.summary.validRows,
              invalid: analyzeState.summary.invalidRows,
            })}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm font-semibold">{t("reset_plan_cols_found")}</p>
              <ul className="mt-1 list-inside list-disc text-sm text-mut">
                {analyzeState.summary.columnsFound.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-late">{t("reset_plan_cols_missing")}</p>
              {analyzeState.summary.columnsMissing.length ? (
                <ul className="mt-1 list-inside list-disc text-sm text-late">
                  {analyzeState.summary.columnsMissing.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-mut">-</p>
              )}
            </div>
          </div>
          <div className="rounded-md border border-line bg-bg p-3 text-sm space-y-1">
            <p className="font-semibold">{t("reset_plan_delete")}</p>
            <p>{t("reset_plan_delete_wo", { n: analyzeState.summary.deleteCounts.workOrders })}</p>
            {mode === "B" && <p>{t("reset_plan_delete_sites", { n: analyzeState.summary.deleteCounts.sites })}</p>}
            {mode === "B" && <p>{t("reset_plan_delete_gens", { n: analyzeState.summary.deleteCounts.generators })}</p>}
            {mode === "B" && <p>{t("reset_plan_delete_emr", { n: analyzeState.summary.deleteCounts.emReadings })}</p>}
            {mode === "A" && deleteOrphanSites && <p>{t("reset_plan_delete_sites", { n: analyzeState.summary.deleteCounts.sites })}</p>}
            <p className="font-semibold text-late">
              {t("reset_plan_nfm_risk", { n: analyzeState.summary.deleteCounts.nfmRiskCount })}
            </p>
          </div>
          <div className="rounded-md border border-line bg-bg p-3 text-sm space-y-1">
            <p className="font-semibold">{t("reset_plan_create")}</p>
            <p>{t("reset_plan_create_wo", { n: analyzeState.summary.createCounts.workOrders })}</p>
            <p>{t("reset_plan_create_sites", { n: analyzeState.summary.createCounts.sites })}</p>
          </div>
          <p className="text-sm">
            {t("reset_plan_missing_sites", { n: analyzeState.summary.missingSitesInDbNotInFile.count })}
            {analyzeState.summary.missingSitesInDbNotInFile.examples.length > 0 && (
              <span className="text-mut"> {t("reset_plan_missing_sites_list", { codes: analyzeState.summary.missingSitesInDbNotInFile.examples.join(", ") })}</span>
            )}
          </p>
          {analyzeState.summary.scopeRegionsNoData.length > 0 && (
            <p className="text-sm text-late">
              {t("reset_plan_scope_warn", { regions: analyzeState.summary.scopeRegionsNoData.join(", ") })}
            </p>
          )}
          {analyzeState.summary.sampleErrors.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-late">Errors (sample)</p>
              <ul className="mt-1 max-h-40 list-inside list-disc overflow-auto text-sm text-late">
                {analyzeState.summary.sampleErrors.map((e, i) => (
                  <li key={i}>{t("row_n", { row: e.row })}: {t(e.key, { code: e.code ?? "" })}</li>
                ))}
              </ul>
            </div>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setStep(3)}>
            {t("next")}
          </button>
        </section>
      )}

      {/* Step 3 */}
      {analyzeState.status === "ready" && step >= 3 && (
        <section className={`rounded-lg border ${dangerBorder} bg-card p-4 shadow-sm space-y-3`}>
          <h2 className="text-lg font-bold">{t("reset_backup_title")}</h2>
          <p className="text-sm text-mut">{t("reset_backup_help")}</p>
          <p className="text-xs text-mut">{t("reset_backup_tip")}</p>
          <button type="button" className="btn btn-secondary" onClick={onDownloadBackup}>
            {t("reset_backup_btn")}
          </button>
          {backupDownloaded && <p className="text-sm font-semibold text-acc">{t("reset_backup_done")}</p>}
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(4)} disabled={!backupDownloaded}>
              {t("next")}
            </button>
          </div>
        </section>
      )}

      {/* Step 4 */}
      {analyzeState.status === "ready" && step >= 4 && (
        <section className={`rounded-lg border ${dangerBorder} bg-card p-4 shadow-sm space-y-3`}>
          <h2 className="text-lg font-bold">{t("reset_confirm_title")}</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={backupDownloaded} readOnly />
            {t("reset_confirm_backup_tick")}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-mut">{t("reset_confirm_phrase", { phrase: expectedPhrase })}</span>
            <input
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              className={`${inputCls} w-full max-w-sm`}
              dir="ltr"
              placeholder={expectedPhrase}
            />
          </label>
          <button
            type="button"
            onClick={onExecute}
            disabled={pending || !backupDownloaded || confirmPhrase !== expectedPhrase}
            className="btn disabled:opacity-50 bg-late text-white hover:opacity-90"
          >
            {pending ? t("reset_executing") : t("reset_execute")}
          </button>
          {executeState.status === "error" && <p className="text-sm font-semibold text-late">{executeState.message}</p>}
          {executeState.status === "done" && (
            <div className="rounded-md border border-line bg-bg p-3 text-sm">
              <p className="font-semibold">{executeState.message}</p>
              <Link className="mt-2 inline-block font-semibold text-acc underline" href="/dashboard">
                {t("reset_back_dashboard")}
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
