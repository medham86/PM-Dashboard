import Link from "next/link";
import { Suspense } from "react";
import { clerkClient } from "@clerk/nextjs/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import SyncUsersButton from "./SyncUsersButton";
import UsersBanner from "./UsersBanner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ q?: string; page?: string; done?: string }> };

export default async function UsersPage({ searchParams }: Props) {
  await requireAdmin();
  const { t } = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const page = Math.max(0, Number(sp.page) || 0);
  const limit = 20;
  const offset = page * limit;

  const client = await clerkClient();
  const listRes = await client.users.getUserList({
    limit,
    offset,
    orderBy: "-created_at",
    ...(q ? { query: q } : {}),
  });
  const users = listRes.data ?? [];
  const totalCount = listRes.totalCount ?? users.length;

  const ids = users.map((u) => u.id);
  const scopes = ids.length
    ? await db.userScope.findMany({ where: { clerkUserId: { in: ids } }, orderBy: [{ nfmRegion: "asc" }, { subRegion: "asc" }] })
    : [];
  const scopesByUser = new Map<string, typeof scopes>();
  for (const s of scopes) {
    const arr = scopesByUser.get(s.clerkUserId) ?? [];
    arr.push(s);
    scopesByUser.set(s.clerkUserId, arr);
  }

  function scopeSummary(role: string, clerkUserId: string) {
    if (role === "admin") return t("users_regions_all");
    const list = scopesByUser.get(clerkUserId) ?? [];
    if (list.length === 0) return t("users_regions_none");
    const byRegion = new Map<string, string[]>();
    const whole: string[] = [];
    for (const s of list) {
      if (!s.subRegion) whole.push(s.nfmRegion);
      else {
        const arr = byRegion.get(s.nfmRegion) ?? [];
        arr.push(s.subRegion);
        byRegion.set(s.nfmRegion, arr);
      }
    }
    const parts: string[] = [];
    for (const r of whole) parts.push(t("users_regions_whole", { r }));
    for (const [r, subs] of byRegion.entries()) parts.push(t("users_regions_parts", { r, s: subs.join(", ") }));
    return parts.join(" · ");
  }

  const pages = Math.max(1, Math.ceil(totalCount / limit));
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/admin/users?${p.toString()}`;
  };

  return (
    <div className="space-y-4">
      <Suspense fallback={null}>
        <UsersBanner />
      </Suspense>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold">{t("users_title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <SyncUsersButton />
          <Link href="/admin/users/new" className="btn btn-primary">
            + {t("users_add")}
          </Link>
        </div>
      </div>
      <form method="get" className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder={t("users_search_ph")}
          className="input min-w-52 flex-1"
        />
        <button className="btn btn-secondary" type="submit">
          Search
        </button>
      </form>
      <div className="overflow-x-auto rounded-lg border border-line bg-card shadow-sm">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-bg/60 text-mut">
            <tr>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_name")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_email")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_role")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_regions")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_status")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("users_col_actions")}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const rawRole = (u.publicMetadata as { role?: string } | undefined)?.role;
              const roleKey = rawRole === "admin" || rawRole === "nfm" || rawRole === "supervisor" || rawRole === "engineer" ? rawRole : "engineer";
              const email = u.emailAddresses?.[0]?.emailAddress ?? "—";
              const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || email;
              const disabled = u.banned === true;
              return (
                <tr key={u.id} className="border-t border-line hover:bg-bg/40">
                  <td className="px-3 py-2 font-semibold">{name}</td>
                  <td className="px-3 py-2">{email}</td>
                  <td className="px-3 py-2">{t(`role_${roleKey}` as "role_admin")}</td>
                  <td className="max-w-md whitespace-normal px-3 py-2 text-xs text-mut">{scopeSummary(roleKey, u.id)}</td>
                  <td className="px-3 py-2">
                    <span className={`badge ${disabled ? "bg-late" : "bg-ok"}`}>
                      {disabled ? t("users_status_disabled") : t("users_status_active")}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/admin/users/${u.id}`} className="text-sm font-semibold text-acc hover:underline">
                      {t("users_edit")}
                    </Link>
                  </td>
                </tr>
              );
            })}
            {!users.length && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-mut">{t("no_results")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-mut">
        <span>
          {totalCount} users · page {page + 1} / {pages}
        </span>
        <span className="flex gap-4 font-semibold text-acc">
          {page > 0 && <Link href={qs({ page: String(page - 1) })}>{t("prev")}</Link>}
          {page + 1 < pages && <Link href={qs({ page: String(page + 1) })}>{t("next")}</Link>}
        </span>
      </div>
    </div>
  );
}
