"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createUserAction, type ActionResult } from "../actions";
import { useT } from "@/lib/i18n/client";
import RegionPicker, { type RegionTree } from "../RegionPicker";

function genPassword(len = 14) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  let out = "";
  const arr = new Uint32Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(arr);
  else for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * chars.length);
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

export default function NewUserForm({ regions }: { regions: RegionTree[] }) {
  const t = useT();
  const [state, setState] = useState<ActionResult>({ ok: false, message: "" });
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState("engineer");
  const [password, setPassword] = useState("");
  const [scopesJson, setScopesJson] = useState("[]");
  const input = "input";

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("role", role);
    fd.set("password", password);
    fd.set("scopes", scopesJson);
    startTransition(async () => {
      const res = await createUserAction({ ok: false, message: "" }, fd);
      setState(res);
    });
  }

  const successMsg = state && state.ok ? state.message : null;

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-lg border border-line bg-card p-5 shadow-sm sm:grid-cols-2">
      <label className="block text-sm">
        <span className="mb-1 block text-mut">{t("users_f_first")}</span>
        <input name="firstName" className={input} required />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-mut">{t("users_f_last")}</span>
        <input name="lastName" className={input} required />
      </label>
      <label className="block text-sm sm:col-span-2">
        <span className="mb-1 block text-mut">{t("users_f_email")}</span>
        <input name="email" type="email" className={input} dir="ltr" required />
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
      <label className="block text-sm">
        <span className="mb-1 block text-mut">{t("users_f_password")}</span>
        <div className="flex gap-2">
          <input
            className={`${input} flex-1`}
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={10}
          />
          <button
            type="button"
            className="btn btn-secondary min-h-9 px-3 py-2 text-sm"
            onClick={() => setPassword(genPassword())}
          >
            {t("users_gen_pw")}
          </button>
        </div>
      </label>
      <div className="sm:col-span-2">
        <p className="mb-2 text-sm font-semibold">{t("users_regions_title")}</p>
        <RegionPicker regions={regions} initial={[]} role={role} disabled={pending} onChange={setScopesJson} />
      </div>

      {state && !state.ok && state.message && (
        <p className="rounded-md border border-late p-3 text-sm font-semibold text-late sm:col-span-2">{state.message}</p>
      )}
      {successMsg && (
        <div className="rounded-md border border-line bg-bg p-3 text-sm sm:col-span-2">
          <p className="font-semibold text-ink">{successMsg}</p>
          <p className="mt-1 text-xs text-mut">{t("users_pw_hint")}</p>
        </div>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <button disabled={pending} className="btn btn-primary disabled:opacity-50">
          {t("users_save")}
        </button>
        <Link href="/admin/users" className="btn btn-ghost">
          {t("users_cancel")}
        </Link>
      </div>
    </form>
  );
}
