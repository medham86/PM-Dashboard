import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import ImportForm from "./ImportForm";

export const maxDuration = 60; // seconds; raise if you import many thousands of rows

export default async function ImportPage() {
  await requireAdmin();
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-xl font-extrabold">{t("imp_title")}</h1>
      <p className="text-sm text-mut">{t("imp_help")}</p>
      <p className="text-sm">
        {t("imp_template_help")}{" "}
        <a className="font-semibold text-acc underline" href="/api/template?fy=FY26-27">{t("btn_template")}</a>
      </p>
      <p className="text-sm">
        <Link className="font-semibold text-acc underline" href="/admin/reset">{t("reset_link_from_import")}</Link>
      </p>
      <ImportForm />
    </div>
  );
}
