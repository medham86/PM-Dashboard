import { db } from "@/lib/db";
import { requireEditor, workOrderScope } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import NewSiteForm from "./NewSiteForm";

export default async function NewSitePage() {
  const viewer = await requireEditor();
  const { t } = await getT();
  const scope = await workOrderScope(viewer);

  const [pairs, powers, latest] = await Promise.all([
    db.workOrder.groupBy({ by: ["nfmRegion", "subRegion"], where: { AND: [scope] } }),
    db.site.groupBy({ by: ["powerType"], where: { powerType: { not: null } } }),
    db.workOrder.findFirst({ where: { kind: "PM", AND: [scope] }, orderBy: { fiscalYear: "desc" }, select: { fiscalYear: true } }),
  ]);

  return (
    <div className="mx-auto max-w-[760px] space-y-4">
      <h1 className="text-xl font-extrabold">{t("new_title")}</h1>
      <NewSiteForm
        regions={[...new Set(pairs.map((p) => p.nfmRegion))]}
        subs={[...new Set(pairs.map((p) => p.subRegion))]}
        powers={powers.map((p) => p.powerType!).filter(Boolean)}
        defaultFy={latest?.fiscalYear ?? ""}
      />
    </div>
  );
}
