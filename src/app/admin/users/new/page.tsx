import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import NewUserForm from "./NewUserForm";

export default async function NewUserPage() {
  await requireAdmin();
  const { t } = await getT();
  const rows = await db.workOrder.groupBy({ by: ["nfmRegion", "subRegion"], orderBy: [{ nfmRegion: "asc" }, { subRegion: "asc" }] });
  const byRegion = new Map<string, string[]>();
  for (const r of rows) {
    const arr = byRegion.get(r.nfmRegion) ?? [];
    if (r.subRegion && !arr.includes(r.subRegion)) arr.push(r.subRegion);
    byRegion.set(r.nfmRegion, arr);
  }
  const regions = [...byRegion.entries()].map(([region, subs]) => ({ region, subs }));

  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-xl font-extrabold">{t("users_new_title")}</h1>
      <NewUserForm regions={regions} />
    </div>
  );
}
