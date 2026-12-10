"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { SortKey } from "@/lib/sites-query";

type Props = {
  label: string;
  sortKey: SortKey;
  title?: string;
  shortLabel?: string;
  center?: boolean;
};

function Arrow({ state }: { state: "off" | "asc" | "desc" }) {
  const size = 11;
  if (state === "asc") {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 19V5" />
        <path d="M6 11l6-6 6 6" />
      </svg>
    );
  }
  if (state === "desc") {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 5v14" />
        <path d="M18 13l-6 6-6-6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="opacity-50">
      <path d="M7 15l5-6 5 6" />
      <path d="M7 9l5 6 5-6" />
    </svg>
  );
}

export default function SortHeader({ label, sortKey, title, shortLabel, center }: Props) {
  const sp = useSearchParams();
  const cur = (sp.get("sort") ?? "") === sortKey ? (sp.get("dir") === "desc" ? "desc" : "asc") : null;
  const state: "off" | "asc" | "desc" = cur ?? "off";
  const nextDir = cur === null ? "asc" : cur === "asc" ? "desc" : null;

  const qs = new URLSearchParams(sp.toString());
  if (nextDir) {
    qs.set("sort", sortKey);
    qs.set("dir", nextDir);
  } else {
    qs.delete("sort");
    qs.delete("dir");
  }
  qs.set("page", "1");

  const href = `/dashboard/sites?${qs.toString()}`;
  const ariaSort = state === "asc" ? "ascending" : state === "desc" ? "descending" : "none";
  const display = shortLabel ?? label;

  return (
    <th
      className={`px-2 py-2 font-semibold text-muted text-[11px] sm:text-xs tracking-normal [html[lang='en']_&]:tracking-wide ${center ? "text-center" : "text-start"}`}
      aria-sort={ariaSort}
      title={title ?? label}
    >
      <Link
        href={href}
        className={`inline-flex min-h-8 items-center gap-1 rounded-sm px-1 py-1 hover:bg-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc ${center ? "justify-center" : ""} ${state !== "off" ? "text-ink underline decoration-2 underline-offset-4" : "text-inherit"}`}
      >
        <span className="whitespace-nowrap">{display}</span>
        <span className={`inline-flex shrink-0 ${state === "off" ? "text-muted" : "text-acc"}`}>
          <Arrow state={state} />
        </span>
      </Link>
    </th>
  );
}
