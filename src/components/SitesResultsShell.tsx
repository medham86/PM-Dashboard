"use client";

import { useState } from "react";
import Filters, { type GeoNode } from "@/components/Filters";

export default function SitesResultsShell({
  geo,
  priorities,
  children,
}: {
  geo: GeoNode[];
  priorities: string[];
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  return (
    <>
      <Filters geo={geo} priorities={priorities} onPendingChange={setPending} />
      <div className={pending ? "opacity-60 pointer-events-none" : ""} aria-busy={pending}>
        {children}
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {pending ? "Updating…" : ""}
      </p>
    </>
  );
}
