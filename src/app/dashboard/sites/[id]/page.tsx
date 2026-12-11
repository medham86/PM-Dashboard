import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import { splitAuditors, computeAllowed } from "@/lib/auditors";
import ReviewForm from "./ReviewForm";
import DetailsForm from "./DetailsForm";
import ReviewNotes from "@/components/ReviewNotes";

export default async function SiteReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { id: idStr } = await params;
  const sp = (await searchParams) ?? {};
  const tab = sp.tab === "details" ? "details" : "review";
  const id = Number(idStr);
  if (!Number.isFinite(id)) notFound();
  const v = await getViewer();
  const scope = await workOrderScope(v);
  const wo = await db.workOrder.findFirst({ where: { id, AND: [scope] }, include: { site: true } });
  if (!wo) notFound();
  const { t } = await getT();
  const editable = canEditRecords(v);

  const allAuditors = await db.nfmAuditor.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const allScopes = await db.userScope.findMany({ select: { clerkUserId: true, nfmRegion: true, subRegion: true } });
  const currentNames = splitAuditors(wo.nfmAuditor);
  const allowedNames = computeAllowed({
    auditors: allAuditors.map((a) => ({ id: a.id, name: a.name, nameKey: a.nameKey, active: a.active, source: a.source as "account" | "manual", clerkUserId: a.clerkUserId })),
    scopes: allScopes,
    record: { nfmRegion: wo.nfmRegion, subRegion: wo.subRegion },
    currentNames,
    showAll: false,
  });
  const allowedKeys = new Set(allowedNames.map((n) => n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim()));
  const legacyNames = currentNames.filter((n) => {
    const k = n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
    return !allowedKeys.has(k);
  });
  const myAuditor = v.role === "nfm" ? allAuditors.find((a) => a.clerkUserId === v.id) : null;

  // options for details
  const regionRows = await db.site.findMany({
    where: { workOrders: { some: { kind: "PM", ...(await workOrderScope(v)) } } },
    select: { nfmRegion: true, subRegion: true, powerType: true },
  });
  const regionSet = new Set<string>();
  const subsByRegion: Record<string, Set<string>> = {};
  const powerSet = new Set<string>();
  for (const r of regionRows) {
    regionSet.add(r.nfmRegion);
    if (!subsByRegion[r.nfmRegion]) subsByRegion[r.nfmRegion] = new Set();
    subsByRegion[r.nfmRegion].add(r.subRegion);
    if (r.powerType) powerSet.add(r.powerType);
  }
  const regions = Array.from(regionSet).sort((a, b) => a.localeCompare(b));
  const subsByRegionObj: Record<string, string[]> = {};
  for (const [k, vset] of Object.entries(subsByRegion)) subsByRegionObj[k] = Array.from(vset).sort((a, b) => a.localeCompare(b));
  const powers = Array.from(powerSet).sort((a, b) => a.localeCompare(b));

  const woCountForSite = await db.workOrder.count({ where: { siteCode: wo.siteCode, kind: "PM" } });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">{t("review_title", { code: wo.siteCode })}</h1>
        <Link href="/dashboard/sites" className="text-sm font-semibold text-acc hover:underline">← {t("nav_sites")}</Link>
      </div>
      <div className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-mut">{t("col_region")}</dt><dd className="font-semibold">{wo.nfmRegion}</dd></div>
          <div><dt className="text-mut">{t("col_sub")}</dt><dd className="font-semibold">{wo.subRegion}</dd></div>
          <div><dt className="text-mut">{t("f_planned")}</dt><dd className="tabular-nums">{wo.plannedMonth ? wo.plannedMonth.toISOString().slice(0, 7) : "—"}</dd></div>
          <div><dt className="text-mut">L1</dt><dd className="tabular-nums">{wo.l1VisitMode === "OFFICE_AUDIT" ? t("audit_office") : fmtDate(wo.l1VisitDate)}</dd></div>
        </dl>
      </div>

      <div className="flex gap-2 border-b border-line">
        <Link href={`/dashboard/sites/${wo.id}?tab=review`} className={`px-3 py-2 text-sm font-semibold ${tab === "review" ? "border-b-2 border-acc text-acc" : "text-muted hover:text-ink"}`}>{t("tab_review")}</Link>
        <Link href={`/dashboard/sites/${wo.id}?tab=details`} className={`px-3 py-2 text-sm font-semibold ${tab === "details" ? "border-b-2 border-acc text-acc" : "text-muted hover:text-ink"}`}>{t("tab_details")}</Link>
      </div>

      {tab === "review" ? (
        <div className="rounded-lg border border-line bg-card p-5 shadow-sm">
          {editable ? (
            <ReviewForm
              initial={{
                id: wo.id,
                finalStatus: wo.finalStatus,
                packageStatus: wo.packageStatus,
                pmQi: wo.pmQi ?? null,
                nfmAuditor: wo.nfmAuditor ?? null,
                pkgIssueDetails: wo.pkgIssueDetails ?? null,
                nfmSnag: wo.nfmSnag ?? null,
              }}
              availableAuditors={allowedNames.map((name) => ({ id: 0, name }))}
              legacyAuditors={legacyNames}
              myAuditorName={myAuditor?.name ?? null}
              isAdmin={v.role === "admin"}
            />
          ) : (
            <div className="space-y-3">
              <p className="text-sm"><span className="text-muted">{t("col_pmqi")}:</span> <span className="font-semibold tabular-nums">{wo.pmQi != null ? `${wo.pmQi}%` : "—"}</span></p>
              <ReviewNotes auditor={wo.nfmAuditor} pkgIssue={wo.pkgIssueDetails} snag={wo.nfmSnag} defaultOpen />
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-line bg-card p-5 shadow-sm">
          <DetailsForm
            initial={{
              workOrderId: wo.id,
              siteCode: wo.siteCode,
              siteUpdatedAt: wo.site.updatedAt.toISOString(),
              woUpdatedAt: wo.updatedAt.toISOString(),
              region: wo.site.nfmRegion,
              subRegion: wo.site.subRegion,
              priority: wo.site.priority,
              siteClass: wo.site.siteClass,
              powerType: wo.site.powerType,
              hasGenerator: wo.site.hasGenerator,
              manualFieldsSite: wo.site.manualFields ?? [],
              manualFieldsWo: wo.manualFields ?? [],
              plannedMonth: wo.plannedMonth ? wo.plannedMonth.toISOString().slice(0, 7) : "",
              prevPmDate: wo.prevPmDate ? wo.prevPmDate.toISOString().slice(0, 10) : "",
              currentPmDate: wo.currentPmDate ? wo.currentPmDate.toISOString().slice(0, 10) : "",
              l1VisitDate: wo.l1VisitDate ? wo.l1VisitDate.toISOString().slice(0, 10) : "",
              l1VisitMode: wo.l1VisitMode ?? "",
              vfVisitDate: wo.vfVisitDate ? wo.vfVisitDate.toISOString().slice(0, 10) : "",
              vfVisitMode: wo.vfVisitMode ?? "",
              packageDate: wo.packageDate ? wo.packageDate.toISOString().slice(0, 10) : "",
              packageWeek: wo.packageWeek != null ? String(wo.packageWeek) : "",
            }}
            regions={regions}
            subsByRegion={subsByRegionObj}
            powers={powers}
            editable={editable}
            isAdmin={v.role === "admin"}
            woCountForSite={woCountForSite}
          />
        </div>
      )}
    </div>
  );
}
