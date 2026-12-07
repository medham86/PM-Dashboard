"use client";

import { useState, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { syncAuditorsAction } from "@/app/admin/auditors/actions";

export default function SyncUsersButton() {
  const t = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");

  function run() {
    setMsg("");
    start(async () => {
      const res = await syncAuditorsAction();
      setMsg(res.ok ? (res.message ?? t("users_saved")) : res.message);
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button type="button" className="btn btn-secondary disabled:opacity-50" disabled={pending} onClick={run}>
        {pending ? t("aud_syncing") : t("aud_sync_users")}
      </button>
      {msg && <p className="text-sm text-mut">{msg}</p>}
    </div>
  );
}
