"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import {
  syncAuditorsAction,
  addManualAuditorAction,
  addManyManualAuditorsAction,
  setAuditorActiveAction,
  renameAuditorAction,
  deleteAuditorAction,
} from "./actions";

type Row = {
  id: number;
  name: string;
  nameKey: string;
  active: boolean;
  source: "account" | "manual";
  clerkUserId: string | null;
  regionSummary: { nfmRegion: string; subRegion: string | null }[];
  usedCount: number;
};

export default function AuditorsClient({ auditors }: { auditors: Row[] }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState("");
  const [newName, setNewName] = useState("");
  const [manyNames, setManyNames] = useState("");
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [updateRecords, setUpdateRecords] = useState(true);

  function doSync() {
    startTransition(async () => {
      const res = await syncAuditorsAction();
      setMsg(res.ok ? res.message ?? t("users_saved") : res.message);
    });
  }

  function doAdd() {
    if (!newName.trim()) return;
    startTransition(async () => {
      const res = await addManualAuditorAction(newName);
      setMsg(res.ok ? (res.message ?? t("users_saved")) : res.message);
      if (res.ok) setNewName("");
    });
  }

  function doAddMany() {
    if (!manyNames.trim()) return;
    startTransition(async () => {
      const res = await addManyManualAuditorsAction(manyNames);
      setMsg(res.ok ? (res.message ?? t("users_saved")) : res.message);
      if (res.ok) setManyNames("");
    });
  }

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-md border border-line bg-card p-3 text-sm">{msg}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={doSync} disabled={pending} className="btn btn-secondary disabled:opacity-50">
          {pending ? t("aud_syncing") : t("aud_sync")}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-card p-4 shadow-sm space-y-2">
          <p className="text-sm font-semibold">{t("aud_add_manual")}</p>
          <div className="flex gap-2">
            <input className="input flex-1" value={newName} onChange={(e) => setNewName(e.target.value)} dir="auto" />
            <button type="button" onClick={doAdd} disabled={pending} className="btn btn-primary disabled:opacity-50">{t("users_save")}</button>
          </div>
        </div>
        <div className="rounded-lg border border-line bg-card p-4 shadow-sm space-y-2">
          <p className="text-sm font-semibold">{t("aud_add_many")}</p>
          <textarea className="input min-h-20 w-full" value={manyNames} onChange={(e) => setManyNames(e.target.value)} dir="auto" />
          <button type="button" onClick={doAddMany} disabled={pending} className="btn btn-secondary disabled:opacity-50">{t("users_save")}</button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-card shadow-sm">
        <table className="w-full min-w-[700px] text-start text-sm">
          <thead className="bg-bg text-mut">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t("users_col_name")}</th>
              <th className="px-3 py-2 text-start font-semibold">Type</th>
              <th className="px-3 py-2 text-start font-semibold">{t("aud_regions")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("users_col_status")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("aud_used", { n: 0 }).replace("0", "")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("users_col_actions")}</th>
            </tr>
          </thead>
          <tbody>
            {auditors.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <td className="px-3 py-2" dir="auto">{a.name}</td>
                <td className="px-3 py-2">{a.source === "account" ? t("aud_type_account") : t("aud_type_manual")}</td>
                <td className="px-3 py-2 text-xs text-mut">
                  {a.source === "account" ? (
                    a.regionSummary.length === 0 ? t("aud_all_regions") : a.regionSummary.map((s) => `${s.nfmRegion}${s.subRegion ? `/${s.subRegion}` : ""}`).join(", ")
                  ) : "-"}
                </td>
                <td className="px-3 py-2">{a.active ? t("users_status_active") : t("users_status_disabled")}</td>
                <td className="px-3 py-2">{t("aud_used", { n: a.usedCount })}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-2">
                    {a.source === "account" && a.clerkUserId && (
                      <Link className="font-semibold text-acc underline" href={`/admin/users/${a.clerkUserId}`}>{t("aud_link_users")}</Link>
                    )}
                    {a.source === "manual" && (
                      <>
                        {renaming === a.id ? (
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <input className="input w-48" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} dir="auto" />
                            <label className="flex items-center gap-1 text-xs">
                              <input type="checkbox" checked={updateRecords} onChange={(e) => setUpdateRecords(e.target.checked)} />
                              {t("aud_update_records")}
                            </label>
                            <button
                              type="button"
                              className="btn btn-secondary text-xs"
                              disabled={pending}
                              onClick={() => {
                                startTransition(async () => {
                                  const res = await renameAuditorAction(a.id, renameValue, updateRecords);
                                  setMsg(res.ok ? (res.message ?? t("users_saved")) : res.message);
                                  if (res.ok) setRenaming(null);
                                });
                              }}
                            >
                              {t("users_save")}
                            </button>
                            <button type="button" className="btn btn-ghost text-xs" onClick={() => setRenaming(null)}>{t("users_cancel")}</button>
                          </span>
                        ) : (
                          <button type="button" className="font-semibold text-acc" onClick={() => { setRenaming(a.id); setRenameValue(a.name); }}>
                            {t("aud_rename")}
                          </button>
                        )}
                        {a.active ? (
                          <button type="button" className="font-semibold text-late" disabled={pending} onClick={() => startTransition(async () => {
                            const res = await setAuditorActiveAction(a.id, false);
                            setMsg(res.ok ? t("users_saved") : res.message);
                          })}>
                            {t("aud_deactivate")}
                          </button>
                        ) : (
                          <button type="button" className="font-semibold text-acc" disabled={pending} onClick={() => startTransition(async () => {
                            const res = await setAuditorActiveAction(a.id, true);
                            setMsg(res.ok ? t("users_saved") : res.message);
                          })}>
                            {t("aud_activate")}
                          </button>
                        )}
                        <button
                          type="button"
                          className="font-semibold text-late"
                          disabled={pending || a.usedCount > 0}
                          title={a.usedCount > 0 ? t("err_auditor_in_use") : ""}
                          onClick={() => {
                            if (!confirm(t("aud_delete_confirm"))) return;
                            startTransition(async () => {
                              const res = await deleteAuditorAction(a.id);
                              setMsg(res.ok ? (res.message ?? t("users_saved")) : res.message);
                            });
                          }}
                        >
                          {t("aud_delete")}
                        </button>
                      </>
                    )}
                    {a.source === "account" && (
                      <button
                        type="button"
                        className="font-semibold text-late"
                        disabled={pending}
                        onClick={() => startTransition(async () => {
                          const res = await setAuditorActiveAction(a.id, !a.active);
                          setMsg(res.ok ? t("users_saved") : res.message);
                        })}
                      >
                        {a.active ? t("aud_deactivate") : t("aud_activate")}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {auditors.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-mut">{t("aud_no_names")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
