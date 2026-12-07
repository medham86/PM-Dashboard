"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";

function GearIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const t = useT();
  const path = usePathname();
  const items: [string, string][] = [
    ["/dashboard", t("nav_home")],
    ["/dashboard/sites", t("nav_sites")],
    ["/dashboard/history", t("nav_history")],
    ["/dashboard/due", t("nav_due")],
  ];
  return (
    <nav className="flex items-center gap-1 overflow-x-auto [scrollbar-width:thin]" aria-label="Primary">
      {items.map(([href, label]) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${active ? "bg-acc text-white" : "text-mut hover:bg-bg hover:text-ink"}`}
          >
            {label}
          </Link>
        );
      })}
      {isAdmin && (
        <Link
          href="/admin/users"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${path.startsWith("/admin") ? "bg-acc text-white" : "text-mut hover:bg-bg hover:text-ink"}`}
        >
          <GearIcon className="size-4" />
          {t("nav_settings")}
        </Link>
      )}
    </nav>
  );
}
