"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";

export default function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const t = useT();
  const path = usePathname();
  const items: [string, string][] = [
    ["/dashboard", t("nav_home")],
    ["/dashboard/sites", t("nav_sites")],
    ["/dashboard/history", t("nav_history")],
    ["/dashboard/due", t("nav_due")],
    ...(isAdmin
      ? ([
          ["/admin/users", t("nav_users")],
          ["/admin/auditors", t("nav_auditors")],
          ["/admin/import", t("nav_import")],
          ["/admin/reset", t("nav_reset")],
        ] as [string, string][])
      : []),
  ];
  return (
    <nav className="flex items-center gap-1">
      {items.map(([href, label]) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${active ? "bg-acc text-white" : "text-mut hover:bg-bg hover:text-ink"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
