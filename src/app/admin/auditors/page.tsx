import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { splitAuditors } from "@/lib/auditors";
import AuditorsClient from "./AuditorsClient";

export const maxDuration = 60;

export default async function AuditorsPage() {
  await requireAdmin();
  const { t } = await getT();

  const auditors = await db.nfmAuditor.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] });
  const scopes = await db.userScope.findMany({ orderBy: [{ clerkUserId: "asc" }, { nfmRegion: "asc" }] });
  const scopeByClerk = new Map<string, { nfmRegion: string; subRegion: string | null }[]>();
  for (const s of scopes) {
    const arr = scopeByClerk.get(s.clerkUserId) ?? [];
    arr.push({ nfmRegion: s.nfmRegion, subRegion: s.subRegion });
    scopeByClerk.set(s.clerkUserId, arr);
  }

  // count usage
  const wos = await db.workOrder.findMany({ where: { nfmAuditor: { not: null } }, select: { nfmAuditor: true } });
  const counts = new Map<string, number>();
  for (const wo of wos) {
    for (const name of splitAuditors(wo.nfmAuditor)) {
      const k = name.toLocaleLowerCase("en-US").normalize("NFKC").replace(/\s+/g, " ").trim();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }

  const rows = auditors.map((a) => ({
    id: a.id,
    name: a.name,
    nameKey: a.nameKey,
    active: a.active,
    source: a.source as "account" | "manual",
    clerkUserId: a.clerkUserId,
    regionSummary: a.clerkUserId ? (scopeByClerk.get(a.clerkUserId) ?? []) : [],
    usedCount: counts.get(a.nameKey) ?? 0,
  }));

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <h1 className="text-xl font-extrabold">{t("aud_title")}</h1>
      <p className="text-sm text-mut">{t("aud_help")}</p>
      <AuditorsClient auditors={rows} />
    </div>
  );
}
