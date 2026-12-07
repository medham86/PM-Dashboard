import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canEditRecords, getViewer, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/labels";
import { splitAuditors, computeAllowed } from "@/lib/auditors";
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
            availableAuditors={allowedNames.map((name) => ({ id: 0, name }))}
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
