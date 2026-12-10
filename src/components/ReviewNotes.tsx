"use client";

import { useState } from "react";
import { parseNotes, splitLongNoteToList } from "@/lib/notes";
import { splitAuditors } from "@/lib/auditors";
import { useT } from "@/lib/i18n/client";

type Props = {
  auditor?: string | null;
  pkgIssue?: string | null;
  snag?: string | null;
  defaultOpen?: boolean;
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] ?? "";
  const b = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return (a + b).toUpperCase() || "?";
}

function CopyButton({ text, label, copiedLabel }: { text: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(ta);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-live="polite" className="text-xs text-muted">
        {copied ? copiedLabel : ""}
      </span>
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex size-8 items-center justify-center rounded-md border border-line bg-card text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
        aria-label={label}
        title={label}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
      </button>
    </span>
  );
}

function ItemsList({ text, emptyLabel }: { text: string; emptyLabel: string }) {
  const t = useT();
  const { items } = parseNotes(text);
  const [showAll, setShowAll] = useState(false);
  const [asList, setAsList] = useState(false);
  if (!items.length) {
    return <p className="px-3 py-3 text-sm text-muted">{emptyLabel}</p>;
  }
  // Optional split for single long unstructured note
  const canSplit = items.length === 1 && !items[0].category && !items[0].n;
  const splitParts = canSplit ? splitLongNoteToList(items[0].text) : null;
  const useSplit = canSplit && splitParts && asList;
  const displayItems = useSplit
    ? splitParts!.map((txt, i) => ({ n: i + 1, text: txt, critical: false as const, category: undefined as string | undefined }))
    : items;
  const visible = showAll ? displayItems : displayItems.slice(0, 6);
  return (
    <div className="min-w-0">
      {canSplit && splitParts ? (
        <div className="px-3 pt-2">
          <button
            type="button"
            className="text-xs font-semibold text-[var(--acc)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
            onClick={() => setAsList((v) => !v)}
          >
            {asList ? t("rn_show_as_paragraph") : t("rn_show_as_list")}
          </button>
        </div>
      ) : null}
      <ol className="min-w-0 divide-y divide-[var(--line)]">
        {visible.map((it, idx) => (
          <li
            key={idx}
            className={`flex min-w-0 gap-3 px-3 py-2.5 text-[14px] leading-[1.7] text-ink ${it.critical ? "bg-[color-mix(in_srgb,var(--late)_10%,transparent)] border-s-[3px] border-s-[var(--late)] ps-2.5" : ""}`}
          >
            <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] text-xs font-semibold text-ink">
              {it.n ?? idx + 1}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {it.category ? (
                <span className="me-2 inline-flex rounded-sm border border-line bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] px-1.5 py-0.5 text-xs text-muted">{it.category}</span>
              ) : null}
              <span dir="auto">{it.text}</span>
              {it.critical ? (
                <span className="ms-2 inline-flex rounded-sm px-1.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: "var(--pill-late)" }}>
                  {t("rn_critical")}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {displayItems.length > 6 ? (
        <div className="px-3 py-2">
          <button
            type="button"
            className="text-sm font-semibold text-[var(--acc)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? t("rn_show_less") : t("rn_show_all", { n: displayItems.length })}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function ReviewNotes({ auditor, pkgIssue, snag, defaultOpen }: Props) {
  const t = useT();
  const pkg = pkgIssue ?? "";
  const sn = snag ?? "";
  const pkgParsed = parseNotes(pkg);
  const snParsed = parseNotes(sn);
  const totalCritical = pkgParsed.critical + snParsed.critical;
  const totalItems = pkgParsed.items.length + snParsed.items.length;
  const auditors = splitAuditors(auditor);

  return (
    <details className="group rounded-lg border border-line bg-card" open={defaultOpen}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]">
        <span className="inline-flex size-5 items-center justify-center text-muted transition-transform group-open:rotate-90 rtl:group-open:-rotate-90" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </span>
        <span className="text-sm font-semibold text-ink">{t("rn_title")}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {pkgParsed.items.length > 0 ? (
            <span className="badge" style={{ backgroundColor: "var(--pill-plan)" }}>
              {t("rn_issues_count", { n: pkgParsed.items.length })}
            </span>
          ) : null}
          {snParsed.items.length > 0 ? (
            <span className="badge" style={{ backgroundColor: "var(--pill-run)" }}>
              {t("rn_snags_count", { n: snParsed.items.length })}
            </span>
          ) : null}
          {totalCritical > 0 ? (
            <span className="badge" style={{ backgroundColor: "var(--pill-late)" }}>
              {t("rn_critical_count", { n: totalCritical })}
            </span>
          ) : null}
        </span>
        <span className="ms-auto text-xs text-muted">{totalItems > 0 ? `${totalItems}` : ""}</span>
      </summary>
      <div className="space-y-4 border-t border-line p-3">
        {auditors.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted">{t("rn_auditor_label")}</span>
            {auditors.map((name) => (
              <span key={name} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] px-2 py-1 text-sm text-ink" dir="auto">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--acc)_18%,transparent)] text-[11px] font-bold text-ink">
                  {initialsOf(name)}
                </span>
                {name}
              </span>
            ))}
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="overflow-hidden rounded-lg border border-line bg-card" style={{ borderInlineStart: "3px solid var(--plan)" }}>
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <span className="inline-flex size-6 items-center justify-center text-[var(--plan)]" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <path d="M14 2v6h6"></path>
                  <path d="M16 13H8"></path>
                  <path d="M16 17H8"></path>
                  <path d="M10 9H8"></path>
                </svg>
              </span>
              <span className="text-[13px] font-semibold text-ink">{t("rn_pkg_title")}</span>
              <span className="badge" style={{ backgroundColor: "var(--pill-plan)" }}>
                {pkgParsed.items.length}
              </span>
              <span className="ms-auto">
                <CopyButton text={pkg} label={t("rn_copy")} copiedLabel={t("rn_copied")} />
              </span>
            </div>
            <ItemsList text={pkg} emptyLabel={t("rn_empty_issues")} />
          </div>
          <div className="overflow-hidden rounded-lg border border-line bg-card" style={{ borderInlineStart: "3px solid var(--run)" }}>
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <span className="inline-flex size-6 items-center justify-center text-[var(--run)]" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                  <line x1="12" y1="9" x2="12" y2="13"></line>
                  <line x1="12" y1="17" x2="12.01" y2="17"></line>
                </svg>
              </span>
              <span className="text-[13px] font-semibold text-ink">{t("rn_snag_title")}</span>
              <span className="badge" style={{ backgroundColor: "var(--pill-run)" }}>
                {snParsed.items.length}
              </span>
              <span className="ms-auto">
                <CopyButton text={sn} label={t("rn_copy")} copiedLabel={t("rn_copied")} />
              </span>
            </div>
            <ItemsList text={sn} emptyLabel={t("rn_empty_snags")} />
          </div>
        </div>
      </div>
    </details>
  );
}
