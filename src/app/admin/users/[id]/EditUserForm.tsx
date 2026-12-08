"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateUserAction, type ActionResult } from "../actions";
import { setUserDisabledAction, deleteUserAction, setUserPasswordAction } from "../user-actions";
import { useT } from "@/lib/i18n/client";
import RegionPicker, { type RegionTree } from "../RegionPicker";

export default function EditUserForm({
  clerkUserId,
  initialFirstName,
  initialLastName,
  initialEmail,
  initialRole,
  banned,
  regions,
  initialScopes,
  affectedRecordsCount = 0,
  isNfmCurrent = false,
}: {
  clerkUserId: string;
  initialFirstName: string;
  initialLastName: string;
  initialEmail: string;
  initialRole: string;
  banned: boolean;
  regions: RegionTree[];
  initialScopes: { region: string; whole: boolean; subs: string[] }[];
  affectedRecordsCount?: number;
  isNfmCurrent?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<ActionResult>({ ok: true, message: "" });
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState(initialRole);
  const [scopesJson, setScopesJson] = useState(JSON.stringify(initialScopes));
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [updateAuditorRecords, setUpdateAuditorRecords] = useState(true);
  const input = "input";

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("clerkUserId", clerkUserId);
    fd.set("role", role);
    fd.set("scopes", scopesJson);
    fd.set("updateAuditorRecords", updateAuditorRecords ? "on" : "");
    startTransition(async () => {
      const res = await updateUserAction({ ok: true, message: "" }, fd);
      if (res.ok && res.done) {
        router.replace(`/admin/users?done=${res.done}`);
        return;
      }
      if (res.ok) {
        router.replace("/admin/users?done=updated");
        return;
      }
      setState(res);
    });
  }

  async function onToggleDisabled() {
    if (busy || pending) return;
    setBusy(true);
    try {
      const res = await setUserDisabledAction(clerkUserId, !banned);
      if (res && !res.ok) {
        setState(res);
        return;
      }
      router.replace(`/admin/users?done=${banned ? "enabled" : "disabled"}`);
    } catch (e) {
      console.error(e);
      setState({ ok: false, message: t("save_failed") });
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (busy || pending) return;
    if (!confirm(t("users_delete_confirm"))) return;
    setBusy(true);
    try {
      const res = await deleteUserAction(clerkUserId);
      if (res && !res.ok) {
        setState(res);
        return;
      }
      router.replace("/admin/users?done=deleted");
    } catch (e) {
      console.error(e);
      setState({ ok: false, message: t("save_failed") });
    } finally {
      setBusy(false);
    }
  }

  async function onSetPassword() {
    if (!newPw || busy || pending) return;
    setBusy(true);
    try {
      const res = await setUserPasswordAction(clerkUserId, newPw);
      if (res && !res.ok) {
        setState(res);
        return;
      }
      router.replace("/admin/users?done=updated");
    } catch (e) {
      console.error(e);
      setState({ ok: false, message: t("save_failed") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="grid gap-4 rounded-lg border border-line bg-card p-5 shadow-sm sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-mut">{t("users_f_first")}</span>
          <input name="firstName" className={input} defaultValue={initialFirstName} required />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-mut">{t("users_f_last")}</span>
          <input name="lastName" className={input} defaultValue={initialLastName} required />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block text-mut">{t("users_f_email")}</span>
          <input className={`${input} bg-bg`} value={initialEmail} readOnly dir="ltr" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-mut">{t("users_f_role")}</span>
          <select className={input} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="admin">{t("role_admin")}</option>
            <option value="nfm">{t("role_nfm")}</option>
            <option value="supervisor">{t("role_supervisor")}</option>
            <option value="engineer">{t("role_engineer")}</option>
          </select>
        </label>
        <div className="sm:col-span-2">
          <p className="mb-2 text-sm font-semibold">{t("users_regions_title")}</p>
          <RegionPicker regions={regions} initial={initialScopes} role={role} disabled={pending || busy} onChange={setScopesJson} />
        </div>
        {isNfmCurrent && (
          <div className="sm:col-span-2">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={updateAuditorRecords} onChange={(e) => setUpdateAuditorRecords(e.target.checked)} />
              <span>{t("aud_update_records_label", { n: affectedRecordsCount })}</span>
            </label>
          </div>
        )}
        {state && !state.ok && state.message && (
          <p className="rounded-md border border-late p-3 text-sm font-semibold text-late sm:col-span-2">{state.message}</p>
        )}
        {state && state.ok && state.message && (
          <p className="rounded-md border border-line bg-bg p-3 text-sm sm:col-span-2">{state.message}</p>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <button disabled={pending || busy} className="btn btn-primary disabled:opacity-50">
            {t("users_save")}
          </button>
          <Link href="/admin/users" className="btn btn-ghost">
            {t("users_cancel")}
          </Link>
        </div>
      </form>

      <div className="rounded-lg border border-line bg-card p-5 shadow-sm space-y-3">
        <p className="text-sm font-semibold">{t("users_set_password")}</p>
        <p className="text-xs text-mut">{t("users_set_password_hint")}</p>
        <div className="flex flex-wrap gap-2">
          <input className={`${input} max-w-xs`} dir="ltr" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="**********" />
          <button type="button" disabled={busy || newPw.length < 10} onClick={onSetPassword} className="btn btn-secondary disabled:opacity-50">
            {t("users_save")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || pending} onClick={onToggleDisabled} className="btn btn-ghost disabled:opacity-50">
          {busy ? "…" : banned ? t("users_enable") : t("users_disable")}
        </button>
        <button type="button" disabled={busy || pending} onClick={onDelete} className="btn btn-ghost border-late text-late disabled:opacity-50">
          {busy ? t("users_delete_loading") : t("users_delete")}
        </button>
      </div>
    </div>
  );
}
