"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";

type BannerKind = "created" | "updated" | "deleted" | "disabled" | "enabled" | "notfound" | "updated_sync_failed";

function bannerStyle(kind: BannerKind) {
  if (kind === "notfound") return { border: "border-late", text: "text-late", bg: "bg-bg" };
  if (kind === "updated_sync_failed") return { border: "border-[var(--plan)]", text: "text-[var(--plan)]", bg: "bg-bg" };
  if (kind === "created" || kind === "updated" || kind === "enabled" || kind === "disabled" || kind === "deleted") {
    return { border: "border-line", text: "text-ink", bg: "bg-bg" };
  }
  return { border: "border-line", text: "text-ink", bg: "bg-bg" };
}

export default function UsersBanner() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const done = searchParams.get("done") as BannerKind | null;

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => {
      router.replace(pathname);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [done, pathname, router]);

  if (!done) return null;

  const kind: BannerKind =
    done === "created" ||
    done === "updated" ||
    done === "deleted" ||
    done === "disabled" ||
    done === "enabled" ||
    done === "notfound" ||
    done === "updated_sync_failed"
      ? done
      : "updated";

  const style = bannerStyle(kind);
  const messageKey =
    kind === "created"
      ? "users_banner_created"
      : kind === "updated"
        ? "users_banner_updated"
        : kind === "deleted"
          ? "users_banner_deleted"
          : kind === "disabled"
            ? "users_banner_disabled"
            : kind === "enabled"
              ? "users_banner_enabled"
              : kind === "notfound"
                ? "users_banner_notfound"
                : "users_banner_updated_sync_failed";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border ${style.border} ${style.bg} p-3 text-sm ${style.text}`}
    >
      <span>{t(messageKey as any)}</span>
      <div className="flex items-center gap-3">
        {kind === "updated_sync_failed" && (
          <Link href="/admin/auditors" className="font-semibold text-acc underline">
            {t("nav_auditors")}
          </Link>
        )}
        <button
          type="button"
          className="font-semibold text-acc underline"
          onClick={() => router.replace(pathname)}
        >
          {t("close")}
        </button>
      </div>
    </div>
  );
}
