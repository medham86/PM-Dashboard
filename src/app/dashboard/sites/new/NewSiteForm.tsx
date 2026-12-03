"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { createSite, type NewSiteState } from "../actions";
import { useT } from "@/lib/i18n/client";
import { STATUS_KEYS, statusKey } from "@/lib/labels";

interface Props { regions: string[]; subs: string[]; powers: string[]; defaultFy: string }
const initial: NewSiteState = {};
const input = "w-full rounded-xl border border-line bg-card px-3 py-2 text-sm";

export default function NewSiteForm({ regions, subs, powers, defaultFy }: Props) {
  const t = useT();
  const [s, action, pending] = useActionState(createSite, initial);

  // onSubmit (not <form action>) so React doesn't wipe the fields when validation fails
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  }
  const Label = ({ k, children }: { k: Parameters<typeof t>[0]; children: React.ReactNode }) => (
    <label className="block text-sm"><span className="mb-1 block text-mut">{t(k)}</span>{children}</label>
  );

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm sm:grid-cols-2">
      <Label k="f_code"><input name="code" className={input} dir="ltr" required autoFocus /></Label>
      <Label k="fy"><input name="fy" className={input} dir="ltr" defaultValue={defaultFy} required /></Label>
      <Label k="f_region"><input name="region" list="regions" className={input} /></Label>
      <Label k="f_sub"><input name="sub" list="subs" className={input} /></Label>
      <Label k="f_priority">
        <select name="priority" className={input} defaultValue=""><option value="">—</option>{["P1", "P2", "P3", "P4"].map((p) => <option key={p}>{p}</option>)}</select>
      </Label>
      <Label k="f_class">
        <select name="class" className={input} defaultValue=""><option value="">—</option>{["HC", "LC", "HUB"].map((p) => <option key={p}>{p}</option>)}</select>
      </Label>
      <Label k="f_power"><input name="power" list="powers" className={input} /></Label>
      <Label k="f_planned"><input name="planned" type="month" className={input} /></Label>
      <Label k="f_status">
        <select name="status" className={input} defaultValue=""><option value="">—</option>{STATUS_KEYS.map((k) => <option key={k} value={k}>{t(statusKey(k))}</option>)}</select>
      </Label>

      <datalist id="regions">{regions.map((r) => <option key={r} value={r} />)}</datalist>
      <datalist id="subs">{subs.map((r) => <option key={r} value={r} />)}</datalist>
      <datalist id="powers">{powers.map((r) => <option key={r} value={r} />)}</datalist>

      {s.message && <p className="rounded-xl border border-late p-3 text-sm font-semibold text-late sm:col-span-2">{s.message}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={pending} className="rounded-xl bg-acc px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{t("btn_save")}</button>
        <Link href="/dashboard/sites" className="rounded-xl border border-line px-5 py-2 text-sm font-semibold text-mut">{t("btn_cancel")}</Link>
      </div>
    </form>
  );
}
