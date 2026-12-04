import { notFound } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import EditUserForm from "./EditUserForm";

type Props = { params: Promise<{ id: string }> };

export default async function EditUserPage({ params }: Props) {
  await requireAdmin();
  const { t } = await getT();
  const { id } = await params;
  const client = await clerkClient();
  let user;
  try {
    user = await client.users.getUser(id);
  } catch {
    notFound();
  }

  const role = ((user.publicMetadata as { role?: string } | undefined)?.role as "admin" | "supervisor" | "technician" | "user" | undefined) ?? "user";
  const scopes = await db.userScope.findMany({ where: { clerkUserId: id }, orderBy: [{ nfmRegion: "asc" }, { subRegion: "asc" }] });
  const rows = await db.workOrder.groupBy({ by: ["nfmRegion", "subRegion"], orderBy: [{ nfmRegion: "asc" }, { subRegion: "asc" }] });
  const byRegion = new Map<string, string[]>();
  for (const r of rows) {
    const arr = byRegion.get(r.nfmRegion) ?? [];
    if (r.subRegion && !arr.includes(r.subRegion)) arr.push(r.subRegion);
    byRegion.set(r.nfmRegion, arr);
  }
  const regions = [...byRegion.entries()].map(([region, subs]) => ({ region, subs }));

  const initialScopes = (() => {
    const byR = new Map<string, { whole: boolean; subs: string[] }>();
    for (const s of scopes) {
      if (!s.subRegion) byR.set(s.nfmRegion, { whole: true, subs: [] });
      else {
        const cur = byR.get(s.nfmRegion);
        if (cur?.whole) continue;
        if (cur) cur.subs.push(s.subRegion);
        else byR.set(s.nfmRegion, { whole: false, subs: [s.subRegion] });
      }
    }
    return [...byR.entries()].map(([region, v]) => ({ region, whole: v.whole, subs: v.subs }));
  })();

  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-xl font-extrabold">{t("users_edit_title")}</h1>
      <EditUserForm
        clerkUserId={id}
        initialFirstName={user.firstName ?? ""}
        initialLastName={user.lastName ?? ""}
        initialEmail={user.emailAddresses?.[0]?.emailAddress ?? ""}
        initialRole={role}
        banned={user.banned === true}
        regions={regions}
        initialScopes={initialScopes}
      />
    </div>
  );
}
