"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { createUserAction, type ActionResult } from "../actions";
import { useT } from "@/lib/i18n/client";
import RegionPicker, { type RegionTree } from "../RegionPicker";

type CreatedUser = {
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  password: string;
};

function genPassword(len = 14) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  let out = "";
  const arr = new Uint32Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(arr);
  else for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * chars.length);
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

function roleLabel(t: (k: any, vars?: Record<string, string | number>) => string, role: string) {
  if (role === "admin") return t("role_admin");
  if (role === "nfm") return t("role_nfm");
  if (role === "supervisor") return t("role_supervisor");
  if (role === "engineer") return t("role_engineer");
  return role;
}

export default function NewUserForm({ regions }: { regions: RegionTree[] }) {
  const t = useT();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [state, setState] = useState<ActionResult>({ ok: false, message: "" });
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState("engineer");
  const [password, setPassword] = useState("");
  const [scopesJson, setScopesJson] = useState("[]");
  const [created, setCreated] = useState<CreatedUser | null>(null);
  const [copied, setCopied] = useState(false);
  const input = "input";

  const successData = useMemo(() => {
    if (!state || !state.ok || !state.data) return null;
    const d = state.data;
    const firstName = String(d.firstName ?? "");
    const lastName = String(d.lastName ?? "");
    const email = String(d.email ?? "");
    const createdRole = String(d.role ?? role);
    const pw = String(d.password ?? "");
    if (!email || !pw) return null;
    return { firstName, lastName, email, role: createdRole, password: pw } as CreatedUser;
  }, [state, role]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("role", role);
    fd.set("password", password);
    fd.set("scopes", scopesJson);
    startTransition(async () => {
      const res = await createUserAction({ ok: false, message: "" }, fd);
      setState(res);
      if (res.ok && res.data) {
        const d = res.data;
        const next: CreatedUser = {
          firstName: String(d.firstName ?? ""),
          lastName: String(d.lastName ?? ""),
          email: String(d.email ?? ""),
          role: String(d.role ?? role),
          password: String(d.password ?? ""),
        };
        setCreated(next);
      } else {
        setCreated(null);
      }
    });
  }

  function resetForm() {
    setCreated(null);
    setState({ ok: false, message: "" });
    setRole("engineer");
    setPassword("");
    setScopesJson("[]");
    setCopied(false);
    formRef.current?.reset();
  }

  async function onCopy() {
    const value = created?.password ?? "";
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      return;
    } catch {
      // fallback
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (created) {
    const fullName = `${created.firstName} ${created.lastName}`.trim();
    return (
      <section className="space-y-4 rounded-lg border border-line bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-ink">{t("users_created_title")}</h2>
        <div className="space-y-2 text-sm">
          <p>
            <span className="text-mut">{t("users_f_first")}: </span>
            <span className="font-semibold text-ink">{fullName}</span>
          </p>
          <p>
            <span className="text-mut">{t("users_f_email")}: </span>
            <span className="font-semibold text-ink" dir="ltr">{created.email}</span>
          </p>
          <p>
            <span className="text-mut">{t("users_f_role")}: </span>
            <span className="font-semibold text-ink">{roleLabel(t, created.role)}</span>
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">{t("users_password_once")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${input} max-w-sm`} value={created.password} readOnly dir="ltr" />
            <button type="button" className="btn btn-secondary" onClick={onCopy}>
              {copied ? t("users_pw_copied") : t("users_pw_copy")}
            </button>
          </div>
          <p className="text-xs text-mut">{t("users_password_once_note")}</p>
        </div>
        {state?.ok && state.message && state.message !== t("users_created") && state.message !== t("users_created_title") && (
          <p className="rounded-md border border-line bg-bg p-3 text-sm text-ink">{state.message}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={resetForm}>
            {t("users_added_another")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => router.push("/admin/users")}>
            {t("users_back_to_list")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-4 rounded-lg border border-line bg-card p-5 shadow-sm sm:grid-cols-2">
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
      {state && state.ok && state.message && (
        <div className="rounded-md border border-line bg-bg p-3 text-sm sm:col-span-2">
          <p className="font-semibold text-ink">{state.message}</p>
          <p className="mt-1 text-xs text-mut">{t("users_pw_hint")}</p>
        </div>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <button disabled={pending} className="btn btn-primary disabled:opacity-50">
          {pending ? t("users_save") : t("users_save")}
        </button>
        <Link href="/admin/users" className="btn btn-ghost">
          {t("users_cancel")}
        </Link>
      </div>
    </form>
  );
}
