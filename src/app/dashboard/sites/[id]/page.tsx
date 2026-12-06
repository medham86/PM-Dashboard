import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import { splitAuditors } from "@/lib/auditors";
import ReviewForm from "./ReviewForm";

export default async function SiteReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isFinite(id)) notFound();
  const v = await getViewer();
  const scope = await workOrderScope(v);
  const wo = await db.workOrder.findFirst({ where: { id, AND: [scope] }, include: { site: true } });
  if (!wo) notFound();
  const { t } = await getT();
  const editable = canEditRecords(v);

  // Load auditor options
  const allAuditors = await db.nfmAuditor.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const allScopes = await db.userScope.findMany({ select: { clerkUserId: true, nfmRegion: true, subRegion: true } });
  const scopeByClerk = new Map<string, { nfmRegion: string; subRegion: string | null }[]>();
  for (const s of allScopes) {
    const arr = scopeByClerk.get(s.clerkUserId) ?? [];
    arr.push({ nfmRegion: s.nfmRegion, subRegion: s.subRegion });
    scopeByClerk.set(s.clerkUserId, arr);
  }
  const currentNames = splitAuditors(wo.nfmAuditor);
  const currentKeys = new Set(currentNames.map((n) => n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim()));

  const available = allAuditors.filter((a) => {
    if (a.source === "manual") return true;
    if (!a.clerkUserId) return true;
    const scopes = scopeByClerk.get(a.clerkUserId) ?? [];
    if (scopes.length === 0) return false;
    return scopes.some((sc) => {
      if (sc.nfmRegion !== wo.nfmRegion) return false;
      if (sc.subRegion && sc.subRegion !== wo.subRegion) return false;
      return true;
    });
  });
  const availableKeys = new Set(available.map((a) => a.nameKey));
  const legacyNames = currentNames.filter((n) => {
    const k = n.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
    return !availableKeys.has(k);
  });

  const myAuditor = v.role === "nfm" ? allAuditors.find((a) => a.clerkUserId === v.id) : null;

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
            availableAuditors={available.map((a) => ({ id: a.id, name: a.name }))}
            legacyAuditors={legacyNames}
            myAuditorName={myAuditor?.name ?? null}
            isAdmin={v.role === "admin"}
          />
        ) : (
          <div className="space-y-3 text-sm">
            <p><span className="text-mut">{t("col_pmqi")}:</span> <span className="font-semibold tabular-nums">{wo.pmQi != null ? `${wo.pmQi}%` : "—"}</span></p>
            <p><span className="text-mut">{t("review_auditor")}:</span> <span className="font-semibold" dir="auto">{wo.nfmAuditor || "—"}</span></p>
            <div><p className="text-mut">{t("review_issue")}</p><pre className="mt-1 whitespace-pre-wrap text-ink">{wo.pkgIssueDetails || "—"}</pre></div>
            <div><p className="text-mut">{t("review_snag")}</p><pre className="mt-1 whitespace-pre-wrap text-ink">{wo.nfmSnag || "—"}</pre></div>
          </div>
        )}
      </div>
    </div>
  );
}
