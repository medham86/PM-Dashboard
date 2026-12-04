"use client";

import { useEffect } from "react";
import { useT } from "@/lib/i18n/client";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-lg border border-line bg-card p-6 text-center shadow-sm">
        <h2 className="text-lg font-extrabold text-ink">{t("err_db_title")}</h2>
        <p className="mt-2 text-sm text-mut">{t("err_db_body")}</p>
        <button
          type="button"
          onClick={() => reset()}
          className="btn btn-primary mt-5"
        >
          {t("btn_retry")}
        </button>
      </div>
    </div>
  );
}
