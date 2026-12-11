"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { releaseOverride, updateSiteDetails } from "../actions";
import { useT } from "@/lib/i18n/client";
import { intervalFor } from "@/lib/pm-rules";

export type DetailsInitial = {
  workOrderId: number;
  siteCode: string;
  siteUpdatedAt: string;
  woUpdatedAt: string;
  region: string;
  subRegion: string;
  priority: string | null;
  siteClass: string | null;
  powerType: string | null;
  hasGenerator: boolean;
  manualFieldsSite: string[];
  manualFieldsWo: string[];
  plannedMonth: string;
  prevPmDate: string;
  currentPmDate: string;
  l1VisitDate: string;
  l1VisitMode: string;
  vfVisitDate: string;
  vfVisitMode: string;
  packageDate: string;
  packageWeek: string;
};

export default function DetailsForm({
  initial,
  regions,
  subsByRegion,
  powers,
  editable,
  isAdmin,
  woCountForSite,
}: {
  initial: DetailsInitial;
  regions: string[];
  subsByRegion: Record<string, string[]>;
  powers: string[];
  editable: boolean;
  isAdmin: boolean;
  woCountForSite: number;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [warns, setWarns] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<null | { fd: FormData; oldRegion: string; oldSub: string; newRegion: string; newSub: string; oldMonths: number; newMonths: number }>(null);

  const [region, setRegion] = useState(initial.region);
  const [subRegion, setSubRegion] = useState(initial.subRegion);
  const [priority, setPriority] = useState(initial.priority ?? "");
  const [siteClass, setSiteClass] = useState(initial.siteClass ?? "");
  const [powerType, setPowerType] = useState(initial.powerType ?? "");
  const [plannedMonth, setPlannedMonth] = useState(initial.plannedMonth);
  const [prevPmDate, setPrevPmDate] = useState(initial.prevPmDate);
  const [currentPmDate, setCurrentPmDate] = useState(initial.currentPmDate);
  const [l1VisitDate, setL1VisitDate] = useState(initial.l1VisitDate);
  const [l1VisitMode, setL1VisitMode] = useState(initial.l1VisitMode || "");
  const [vfVisitDate, setVfVisitDate] = useState(initial.vfVisitDate);
  const [vfVisitMode, setVfVisitMode] = useState(initial.vfVisitMode || "");
  const [packageDate, setPackageDate] = useState(initial.packageDate);
  const [packageWeek, setPackageWeek] = useState(initial.packageWeek);

  const formRef = useRef<HTMLFormElement>(null);

  const subsOptions = useMemo(() => {
    const list = subsByRegion[region] ?? [];
    if (subRegion && !list.includes(subRegion)) return [subRegion, ...list];
    return list;
  }, [subsByRegion, region, subRegion]);

  const dirty = useMemo(() => {
    return (
      region !== initial.region ||
      subRegion !== initial.subRegion ||
      priority !== (initial.priority ?? "") ||
      siteClass !== (initial.siteClass ?? "") ||
      powerType !== (initial.powerType ?? "") ||
      plannedMonth !== initial.plannedMonth ||
      prevPmDate !== initial.prevPmDate ||
      currentPmDate !== initial.currentPmDate ||
      l1VisitDate !== initial.l1VisitDate ||
      l1VisitMode !== (initial.l1VisitMode || "") ||
      vfVisitDate !== initial.vfVisitDate ||
      vfVisitMode !== (initial.vfVisitMode || "") ||
      packageDate !== initial.packageDate ||
      packageWeek !== initial.packageWeek
    );
  }, [region, subRegion, priority, siteClass, powerType, plannedMonth, prevPmDate, currentPmDate, l1VisitDate, l1VisitMode, vfVisitDate, vfVisitMode, packageDate, packageWeek, initial]);

  function onRegionChange(next: string) {
    setRegion(next);
    const nextSubs = subsByRegion[next] ?? [];
    if (subRegion && !nextSubs.includes(subRegion)) setSubRegion("");
  }

  function buildFd(): FormData {
    const fd = new FormData();
    fd.set("siteUpdatedAt", initial.siteUpdatedAt);
    fd.set("woUpdatedAt", initial.woUpdatedAt);
    fd.set("region", region);
    fd.set("subRegion", subRegion);
    fd.set("priority", priority);
    fd.set("siteClass", siteClass);
    fd.set("powerType", powerType);
    fd.set("plannedMonth", plannedMonth);
    fd.set("prevPmDate", prevPmDate);
    fd.set("currentPmDate", currentPmDate);
    fd.set("l1VisitDate", l1VisitDate);
    fd.set("l1VisitMode", l1VisitMode);
    fd.set("vfVisitDate", vfVisitDate);
    fd.set("vfVisitMode", vfVisitMode);
    fd.set("packageDate", packageDate);
    fd.set("packageWeek", packageWeek);
    return fd;
  }

  function doSave(fd: FormData) {
    setMsg("");
    setErr("");
    setWarns([]);
    start(async () => {
      const res = await updateSiteDetails(initial.workOrderId, fd);
      if (!res.ok) {
        setErr(res.message);
        return;
      }
      if (res.warnings?.length) setWarns(res.warnings);
      setMsg(t("review_saved"));
      router.refresh();
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty || !editable) return;
    const fd = buildFd();
    const regionChanged = region !== initial.region || subRegion !== initial.subRegion;
    const priorityChanged = priority !== (initial.priority ?? "");
    if (regionChanged || priorityChanged) {
      const oldMonths = intervalFor(initial.priority, initial.siteClass).months;
      const newMonths = intervalFor(priority || null, siteClass || null).months;
      setConfirming({
        fd,
        oldRegion: initial.region,
        oldSub: initial.subRegion,
        newRegion: region,
        newSub: subRegion,
        oldMonths,
        newMonths,
      });
      return;
    }
    doSave(fd);
  }

  function onCancelConfirm() {
    setConfirming(null);
  }
  function onConfirmSave() {
    if (!confirming) return;
    doSave(confirming.fd);
    setConfirming(null);
  }

  function onRelease(scope: "site" | "cycle", field: string) {
    start(async () => {
      const res = await releaseOverride(initial.workOrderId, scope, field);
      if (!res.ok) {
        setErr(res.message);
        return;
      }
      setMsg(res.message ?? t("release_done"));
      router.refresh();
    });
  }

  function ManualBadge({ onReleaseClick }: { onReleaseClick: () => void }) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
        {t("edited_manually")}
        {editable && (
          <button type="button" className="underline" onClick={onReleaseClick} disabled={pending}>
            {t("release_override")}
          </button>
        )}
      </span>
    );
  }

  if (!editable) {
    return <p className="text-sm text-muted">—</p>;
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" onBlur={() => {/* no-op */}}>
      {err && <p className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-900/20 dark:text-red-200">{err}</p>}
      {msg && <p className="rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-800 dark:border-green-900 dark:bg-green-900/20 dark:text-green-200">{msg}</p>}
      {warns.map((w, i) => (
        <p key={i} className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">{w}</p>
      ))}

      <div className="rounded-lg border border-line bg-card p-4 shadow-sm">
        <h3 className="mb-3 text-sm font-extrabold">Site</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("col_region")}</span>
            <input list="dl-regions" value={region} onChange={(e) => onRegionChange(e.target.value)} className="input w-full" readOnly={!isAdmin && !regions.includes(region)} />
            {initial.manualFieldsSite.includes("region") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("site", "region")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("col_sub")}</span>
            <input list="dl-subs" value={subRegion} onChange={(e) => setSubRegion(e.target.value)} className="input w-full" />
            {initial.manualFieldsSite.includes("subRegion") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("site", "subRegion")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("col_priority")}</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className="input w-full">
              <option value="">—</option>
              <option value="P1">P1</option>
              <option value="P2">P2</option>
              <option value="P3">P3</option>
              <option value="P4">P4</option>
            </select>
            {initial.manualFieldsSite.includes("priority") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("site", "priority")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("f_class")}</span>
            <select value={siteClass} onChange={(e) => setSiteClass(e.target.value)} className="input w-full">
              <option value="">—</option>
              <option value="HC">HC</option>
              <option value="LC">LC</option>
              <option value="HUB">HUB</option>
            </select>
            {initial.manualFieldsSite.includes("siteClass") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("site", "siteClass")} /></div>}
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block font-semibold text-ink">{t("field_power_type")}</span>
            <input list="dl-powers" value={powerType} onChange={(e) => setPowerType(e.target.value)} className="input w-full" />
            {initial.manualFieldsSite.includes("powerType") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("site", "powerType")} /></div>}
          </label>
        </div>
      </div>

      <div className="rounded-lg border border-line bg-card p-4 shadow-sm">
        <h3 className="mb-3 text-sm font-extrabold">Cycle (selected FY)</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("field_planned_month")}</span>
            <input type="month" value={plannedMonth} onChange={(e) => setPlannedMonth(e.target.value)} className="input w-full" dir="ltr" />
            {initial.manualFieldsWo.includes("plannedMonth") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("cycle", "plannedMonth")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("field_prev_pm_date")}</span>
            <input type="date" value={prevPmDate} onChange={(e) => setPrevPmDate(e.target.value)} className="input w-full" dir="ltr" />
            {initial.manualFieldsWo.includes("prevPmDate") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("cycle", "prevPmDate")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("field_current_pm_date")}</span>
            <input type="date" value={currentPmDate} onChange={(e) => setCurrentPmDate(e.target.value)} className="input w-full" dir="ltr" />
            {initial.manualFieldsWo.includes("currentPmDate") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("cycle", "currentPmDate")} /></div>}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-ink">{t("field_l1_visit_date")}</span>
              <input type="date" value={l1VisitDate} onChange={(e) => setL1VisitDate(e.target.value)} className="input w-full" dir="ltr" disabled={l1VisitMode === "OFFICE_AUDIT"} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-ink">{t("field_l1_visit_mode")}</span>
              <select value={l1VisitMode} onChange={(e) => { setL1VisitMode(e.target.value); if (e.target.value === "OFFICE_AUDIT") setL1VisitDate(""); }} className="input w-full">
                <option value="">{t("visit_mode_none")}</option>
                <option value="SITE">{t("visit_mode_site")}</option>
                <option value="OFFICE_AUDIT">{t("visit_mode_office")}</option>
              </select>
            </label>
            {(initial.manualFieldsWo.includes("l1VisitDate") || initial.manualFieldsWo.includes("l1VisitMode")) && <div className="sm:col-span-2"><ManualBadge onReleaseClick={() => { onRelease("cycle", "l1VisitDate"); onRelease("cycle", "l1VisitMode"); }} /></div>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-ink">{t("field_vf_visit_date")}</span>
              <input type="date" value={vfVisitDate} onChange={(e) => setVfVisitDate(e.target.value)} className="input w-full" dir="ltr" disabled={vfVisitMode === "OFFICE_AUDIT"} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-ink">{t("field_vf_visit_mode")}</span>
              <select value={vfVisitMode} onChange={(e) => { setVfVisitMode(e.target.value); if (e.target.value === "OFFICE_AUDIT") setVfVisitDate(""); }} className="input w-full">
                <option value="">{t("visit_mode_none")}</option>
                <option value="SITE">{t("visit_mode_site")}</option>
                <option value="OFFICE_AUDIT">{t("visit_mode_office")}</option>
              </select>
            </label>
            {(initial.manualFieldsWo.includes("vfVisitDate") || initial.manualFieldsWo.includes("vfVisitMode")) && <div className="sm:col-span-2"><ManualBadge onReleaseClick={() => { onRelease("cycle", "vfVisitDate"); onRelease("cycle", "vfVisitMode"); }} /></div>}
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("field_package_date")}</span>
            <input type="date" value={packageDate} onChange={(e) => setPackageDate(e.target.value)} className="input w-full" dir="ltr" />
            {initial.manualFieldsWo.includes("packageDate") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("cycle", "packageDate")} /></div>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink">{t("field_package_week")}</span>
            <input type="number" min={1} max={53} value={packageWeek} onChange={(e) => setPackageWeek(e.target.value)} className="input w-full" dir="ltr" />
            {initial.manualFieldsWo.includes("packageWeek") && <div className="mt-1"><ManualBadge onReleaseClick={() => onRelease("cycle", "packageWeek")} /></div>}
          </label>
        </div>
      </div>

      <datalist id="dl-regions">{regions.map((r) => <option key={r} value={r} />)}</datalist>
      <datalist id="dl-subs">{subsOptions.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="dl-powers">{powers.map((p) => <option key={p} value={p} />)}</datalist>

      <div className="flex items-center gap-2">
        <button type="submit" disabled={!dirty || pending} className="btn btn-primary disabled:opacity-50">{t("btn_save")}</button>
        {dirty && <span className="text-xs text-muted">{t("unsaved_changes")}</span>}
      </div>

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-line bg-card p-5 shadow-xl">
            <h3 className="text-lg font-extrabold">{t("confirm_details_title")}</h3>
            <p className="mt-2 text-sm text-muted">{t("confirm_details_body")}</p>
            {(confirming.newRegion !== confirming.oldRegion || confirming.newSub !== confirming.oldSub) && (
              <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                {t("confirm_details_region_move", { code: initial.siteCode, oldRegion: confirming.oldRegion, oldSub: confirming.oldSub, newRegion: confirming.newRegion, newSub: confirming.newSub, n: String(woCountForSite) })}
              </p>
            )}
            {confirming.oldMonths !== confirming.newMonths && (
              <p className="mt-2 text-sm">{t("confirm_details_interval_change", { oldMonths: String(confirming.oldMonths), newMonths: String(confirming.newMonths) })}</p>
            )}
            <div className="mt-4 flex gap-2">
              <button type="button" className="btn btn-primary" onClick={onConfirmSave} disabled={pending}>{t("btn_save")}</button>
              <button type="button" className="btn btn-ghost" onClick={onCancelConfirm} disabled={pending}>{t("btn_cancel")}</button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}