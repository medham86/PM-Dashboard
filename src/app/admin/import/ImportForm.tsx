"use client";

import { startTransition, useActionState, useState } from "react";
import { importPm, type ImportState } from "./actions";
import { useT } from "@/lib/i18n/client";

const initial: ImportState = { status: "idle" };

export default function ImportForm() {
  const t = useT();
  const [s, action, pending] = useActionState(importPm, initial);
  // Keep the file in state: React resets uncontrolled form inputs after each
  // form action, which would clear the file between "check" and "import".
  const [file, setFile] = useState<File | null>(null);
  const [fy, setFy] = useState("FY26-27");
  const field = "input";

  function run(intent: "check" | "import") {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("fy", fy);
    fd.set("intent", intent);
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
        <button type="button" onClick={() => run("import")} disabled={pending || !file} className="btn btn-primary disabled:opacity-50">{t("imp_import")}</button>
      </form>

      {pending && <p className="text-sm text-mut">{t("imp_processing")}</p>}

      {s.message && !pending && (
        <div className={`rounded-lg border bg-card p-4 shadow-sm ${s.status === "error" ? "border-late" : "border-line"}`}>
          <p className="font-semibold">{s.message}</p>
          {s.rows != null && (
            <p className="mt-1 text-sm text-mut">{t("imp_summary", { rows: s.rows, sites: s.sites ?? 0, nostatus: s.withoutStatus ?? 0, errors: s.errors?.length ?? 0, warnings: s.warnings?.length ?? 0 })}</p>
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
