"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  xlsxHref: string;
  csvHref: string;
  labelExcel: string;
  labelCsv: string;
  labelExcelLong?: string;
};

export default function SitesExportMenu({ xlsxHref, csvHref, labelExcel, labelCsv, labelExcelLong }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <a href={xlsxHref} className="btn btn-secondary rounded-e-none border-e-0">
        {labelExcel}
      </a>
      <button
        type="button"
        className="btn btn-secondary rounded-s-none px-2"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={labelCsv}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown") setOpen(true);
        }}
      >
        ▾
      </button>
      {open ? (
        <div role="menu" className="absolute end-0 top-full z-20 mt-1 min-w-48 rounded-md border border-line bg-card p-1 shadow-lg">
          <a
            role="menuitem"
            href={xlsxHref}
            className="block rounded-sm px-3 py-2 text-sm text-ink hover:bg-bg"
            onClick={() => setOpen(false)}
          >
            {labelExcelLong ?? `${labelExcel} (.xlsx)`}
          </a>
          <a
            role="menuitem"
            href={csvHref}
            className="block rounded-sm px-3 py-2 text-sm text-ink hover:bg-bg"
            onClick={() => setOpen(false)}
          >
            {labelCsv}
          </a>
        </div>
      ) : null}
    </div>
  );
}
