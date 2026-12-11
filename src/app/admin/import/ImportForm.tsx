"use client";

import { startTransition, useActionState, useState } from "react";
import { importPm, type ImportState } from "./actions";
import { useT } from "@/lib/i18n/client";

const initial: ImportState = { status: "idle" };

export default function ImportForm() {
  const t = useT();
  const [s, action, pending] = useActionState(importPm, initial);
  const [file, setFile] = useState<File | null>(null);
  const [fy, setFy] = useState("FY26-27");
  const [overwrite, setOverwrite] = useState(false);
  const field = "input";

  function run(intent: "check" | "import") {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("fy", fy);
    fd.set("intent", intent);
    if (overwrite) fd.set("overwriteManual", "on");
    startTransition(() => action(fd));
  }

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => e.preventDefault()} className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-card p-4 shadow-sm">
        <label className="text-sm">
          <span className="mb-1 block text-mut">{t("fy")}</span>
          <input value={fy} onChange={(e) => setFy(e.target.value)} className={`${field} w-32`} dir="ltr" required />
        </label>
        <label className="min-w-60 flex-1 text-sm">
          <span className="mb-1 block text-mut">{t("imp_file")}</span>
          <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={`${field} w-full`} />
        </label>
        <button type="button" onClick={() => run("check")} disabled={pending || !file} className="btn btn-secondary disabled:opacity-50">{t("imp_check")}</button>
        <button type="button" onClick={() => run("import")} disabled={pending || !file} className={`btn ${overwrite ? "btn-danger" : "btn-primary"} disabled:opacity-50`}>{t("imp_import")}</button>
      </form>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} className="mt-1" />
        <span>
          <span className="font-semibold text-ink">{t("import_overwrite_checkbox")}</span>
          <span className="block text-xs text-muted">{t("import_overwrite_help")}</span>
        </span>
      </label>

      {pending && <p className="text-sm text-mut">{t("imp_processing")}</p>}

      {s.message && !pending && (
        <div className={`rounded-lg border bg-card p-4 shadow-sm ${s.status === "error" ? "border-late" : "border-line"}`}>
          <p className="font-semibold">{s.message}</p>
          {s.rows != null && (
            <p className="mt-1 text-sm text-mut">{t("imp_summary", { rows: s.rows, sites: s.sites ?? 0, nostatus: s.withoutStatus ?? 0, errors: s.errors?.length ?? 0, warnings: s.warnings?.length ?? 0 })}</p>
          )}
          {typeof s.conflictCount === "number" && (
            <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-900/20">
              <p className="font-semibold text-amber-900 dark:text-amber-200">{t("import_conflicts_title")}</p>
              <p className="text-amber-900 dark:text-amber-200">{t("import_conflicts_count", { n: String(s.conflictRecords ?? 0) })} ({s.conflictCount} fields)</p>
              {s.status === "imported" && (
                <p className="mt-1 text-xs text-muted">kept {s.keptManual ?? 0} manual values / overwrote {s.overwrittenManual ?? 0}</p>
              )}
              {!!s.conflicts?.length && (
                <div className="mt-2 max-h-64 overflow-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left"><th className="p-1">{t("import_conflicts_table_site")}</th><th className="p-1">{t("import_conflicts_table_field")}</th><th className="p-1">{t("import_conflicts_table_kept")}</th><th className="p-1">{t("import_conflicts_table_excel")}</th></tr></thead>
                    <tbody>
                      {s.conflicts.map((c, i) => (
                        <tr key={i} className="border-t border-amber-200 dark:border-amber-800">
                          <td className="p-1" dir="ltr">{c.site}</td>
                          <td className="p-1">{c.level}:{c.field}</td>
                          <td className="p-1" dir="ltr">{c.kept || "—"}</td>
                          <td className="p-1" dir="ltr">{c.excel || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          {!!s.warnings?.length && (
            <div className="mt-3">
              <p className="text-sm font-semibold text-plan">{t("imp_warnings", { n: s.warnings.length })}</p>
              <ul className="mt-1 max-h-32 list-inside list-disc overflow-auto text-sm text-plan">
                {s.warnings.slice(0, 50).map((w, i) => {
                  if ((w as any).details && w.key === "warn_auditor_not_in_list") {
                    return <li key={i}>{t("row_n", { row: w.row })}: {t(w.key, { code: w.code ?? "", names: (w as any).details })}</li>;
                  }
                  return <li key={i}>{t("row_n", { row: w.row })}: {t(w.key, { code: w.code ?? "" })}</li>;
                })}
              </ul>
            </div>
          )}
          {!!s.errors?.length && (
            <div className="mt-3">
              <p className="text-sm font-semibold text-late">{t("imp_errors", { n: s.errors.length })}</p>
              <ul className="mt-1 max-h-48 list-inside list-disc overflow-auto text-sm text-late">
                {s.errors.slice(0, 50).map((e, i) => <li key={i}>{t("row_n", { row: e.row })}: {t(e.key, { code: e.code ?? "" })}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
