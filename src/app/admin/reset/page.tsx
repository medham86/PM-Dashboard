import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import ResetClient from "./ResetClient";

export const maxDuration = 60;

export default async function ResetPage() {
  await requireAdmin();
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <h1 className="text-xl font-extrabold text-late">{t("reset_title")}</h1>
      <p className="text-sm text-mut">{t("reset_help")}</p>
      <ResetClient />
    </div>
  );
}
