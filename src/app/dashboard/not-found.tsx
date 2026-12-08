import Link from "next/link";
import { getT } from "@/lib/i18n/server";

export default async function DashboardNotFound() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-[640px] rounded-lg border border-line bg-card p-6 shadow-sm">
      <h1 className="text-xl font-extrabold text-ink">{t("nf_title")}</h1>
      <p className="mt-2 text-sm text-mut">{t("nf_body_dashboard")}</p>
      <Link href="/dashboard" className="btn btn-primary mt-4 inline-flex">
        {t("nf_back_dashboard")}
      </Link>
    </div>
  );
}
