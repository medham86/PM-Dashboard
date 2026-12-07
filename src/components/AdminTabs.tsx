"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";

export default function AdminTabs() {
  const t = useT();
  const path = usePathname();
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  const items: [string, string, boolean][] = [
    ["/admin/users", t("nav_users"), false],
    ["/admin/auditors", t("nav_auditors"), false],
    ["/admin/import", t("nav_import"), false],
    ["/admin/reset", t("nav_reset"), true],
  ];

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
    }
  }, [path]);

  return (
    <nav
      aria-label={t("settings_title")}
      className="overflow-x-auto border-b border-line pb-px [scrollbar-width:thin]"
    >
      <div className="flex min-w-max items-center gap-1 sm:gap-2">
        {items.map(([href, label, danger], idx) => {
          const active = path === href || path.startsWith(href + "/");
          return (
            <Link
              key={href}
              ref={active ? activeRef : undefined}
              href={href}
              aria-current={active ? "page" : undefined}
              className={[
                "inline-flex shrink-0 items-center rounded-md border border-transparent px-3 py-2 text-sm font-semibold transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acc focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                active
                  ? danger
                    ? "border-b-2 border-late text-late bg-card"
                    : "border-b-2 border-acc text-acc bg-card"
                  : danger
                    ? "text-late hover:bg-card hover:border-line"
                    : "text-mut hover:bg-card hover:border-line hover:text-ink",
                idx === 3 ? "sm:ms-auto" : "",
              ].join(" ")}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
