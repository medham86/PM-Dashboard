"use client";

import { useTransition } from "react";
import { setLang } from "@/app/actions/lang";
import { useI18n } from "@/lib/i18n/client";

export default function LangToggle() {
  const { lang, t } = useI18n();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => { await setLang(lang === "en" ? "ar" : "en"); })}
      className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-semibold text-acc hover:bg-bg disabled:opacity-50"
    >
      {t("lang_switch")}
    </button>
  );
}
