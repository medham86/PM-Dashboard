"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { clerkClient } from "@clerk/nextjs/server";
import { db, withDbRetry } from "@/lib/db";
import { getViewerOrNull } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import {
  upsertNfmAuditorFromClerk,
  setNfmAuditorInactiveByClerkId,
  renameNfmAuditorByClerkId,
  updateRecordsByExactTokenReplace,
} from "@/lib/auditors-sync";

export type ActionResult = { ok: true; message?: string; data?: Record<string, unknown>; done?: string } | { ok: false; message: string };

const ROLES = ["admin", "nfm", "supervisor", "engineer"] as const;
type Role = (typeof ROLES)[number];

async function requireAdminAction() {
  const v = await getViewerOrNull();
  if (!v || v.role !== "admin") return { ok: false as const, message: (await getT()).t("err_forbidden") };
  return { ok: true as const, viewer: v };
}

export interface RegionPickerInput {
  region: string;
  whole: boolean;
  subs: string[];
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

async function countAdmins(client: Awaited<ReturnType<typeof clerkClient>>) {
  // count users with role admin (list and scan small sets; Clerk list is paged)
  let offset = 0;
  const limit = 100;
  let admins = 0;
  for (;;) {
    const res = await client.users.getUserList({ limit, offset, orderBy: "-created_at" });
    const data = res.data ?? [];
    for (const u of data) {
      const role = (u.publicMetadata as { role?: string } | undefined)?.role;
      if (role === "admin") admins++;
    }
    if (data.length < limit) break;
    offset += limit;
    if (offset > 2000) break; // safety
  }
  return admins;
}

export async function createUserAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;

  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  const password = String(formData.get("password") ?? "");

  if (!firstName || !lastName) return { ok: false, message: t("users_err_name") };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: t("users_err_email") };
  if (!ROLES.includes(role)) return { ok: false, message: t("users_err_role") };
  if (password.length < 10) return { ok: false, message: t("users_err_pw_len") };

  const scopesJson = String(formData.get("scopes") ?? "[]");
  let scopes: RegionPickerInput[] = [];
  try {
    scopes = JSON.parse(scopesJson) as RegionPickerInput[];
  } catch {
    scopes = [];
  }

  const dbRegions = await db.workOrder.groupBy({ by: ["nfmRegion", "subRegion"] });
  const allowedByRegion = new Map<string, Set<string>>();
  for (const r of dbRegions) {
    if (!allowedByRegion.has(r.nfmRegion)) allowedByRegion.set(r.nfmRegion, new Set());
    if (r.subRegion) allowedByRegion.get(r.nfmRegion)!.add(r.subRegion);
  }
  const validScopes: { nfmRegion: string; subRegion: string | null }[] = [];
  if (role === "nfm" || role === "engineer") {
    for (const s of scopes) {
      if (!allowedByRegion.has(s.region)) continue;
      if (s.whole) {
        validScopes.push({ nfmRegion: s.region, subRegion: null });
      } else {
        const subsSet = allowedByRegion.get(s.region)!;
        for (const sub of s.subs ?? []) {
          if (subsSet.has(sub)) validScopes.push({ nfmRegion: s.region, subRegion: sub });
        }
      }
    }
    const seen = new Set<string>();
    const dedup = validScopes.filter((v) => {
      const k = `${v.nfmRegion}||${v.subRegion ?? ""}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (dedup.length === 0) {
      return { ok: false, message: t("users_err_has_regions_needed") };
    }
    validScopes.length = 0;
    validScopes.push(...dedup);
  }

  let clerkUserId: string | null = null;
  try {
    const client = await clerkClient();
    const user = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName,
      lastName,
      publicMetadata: { role },
    });
    clerkUserId = user.id;
  } catch (e: unknown) {
    const clerkErr = e as { errors?: { code?: string; longMessage?: string; message?: string }[] };
    const code = clerkErr?.errors?.[0]?.code ?? "";
    const longMsg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message || "";
    if (code.includes("form_identifier_exists") || longMsg.toLowerCase().includes("already")) {
      return { ok: false, message: t("users_err_email_exists") };
    }
    if (longMsg.toLowerCase().includes("password") || code.toLowerCase().includes("password")) {
      return { ok: false, message: longMsg || t("users_err_pw_weak") };
    }
    if (longMsg.toLowerCase().includes("email") || code.toLowerCase().includes("email")) {
      return { ok: false, message: longMsg || t("users_err_email") };
    }
    console.error("createUser Clerk error:", e);
    return { ok: false, message: longMsg ? t("users_err_clerk", { msg: longMsg }) : t("save_failed") };
  }

  if ((role === "nfm" || role === "engineer") && validScopes.length > 0 && clerkUserId) {
    try {
      await withDbRetry(async () => {
        await db.userScope.deleteMany({ where: { clerkUserId } });
        await db.userScope.createMany({
          data: validScopes.map((s) => ({ clerkUserId, nfmRegion: s.nfmRegion, subRegion: s.subRegion })),
        });
      });
    } catch (e) {
      console.error("createUser scopes save failed (Clerk user created):", e);
      return { ok: false, message: t("save_failed") };
    }
  } else if ((role === "nfm" || role === "engineer") && clerkUserId) {
    // validated above
  } else if ((role === "admin" || role === "supervisor") && clerkUserId) {
    try {
      await withDbRetry(async () => {
        await db.userScope.deleteMany({ where: { clerkUserId } });
      });
    } catch (e) {
      console.error("createUser clear scopes failed:", e);
    }
  }

  // Auditor sync for NFM role
  let auditorSyncFailed = false;
  if (clerkUserId && role === "nfm") {
    try {
      await upsertNfmAuditorFromClerk(clerkUserId, firstName, lastName, email);
    } catch (e) {
      console.error("auditor sync failed after user create:", e);
      auditorSyncFailed = true;
    }
  }

  try {
    await db.auditLog.create({
      data: {
        action: "USER_CREATED",
        userId: authz.viewer.id,
        userName: authz.viewer.name,
        newValue: `${email} role=${role}`,
      },
    });
  } catch (e) {
    console.error("audit log failed:", e);
  }

  revalidatePath("/admin/users");
  if (auditorSyncFailed) {
    return { ok: true, message: t("aud_sync_warn"), data: { email, role, password, firstName, lastName } };
  }
  return { ok: true, message: t("users_created"), data: { email, role, password, firstName, lastName } };
}

export async function updateUserAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;

  const clerkUserId = String(formData.get("clerkUserId") ?? "").trim();
  if (!clerkUserId) return { ok: false, message: t("err_invalid") };

  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  if (!firstName || !lastName) return { ok: false, message: t("users_err_name") };
  if (!ROLES.includes(role)) return { ok: false, message: t("users_err_role") };

  const client = await clerkClient();
  let existing;
  try {
    existing = await client.users.getUser(clerkUserId);
  } catch (e) {
    if (isRedirectError(e)) throw e;
    return { ok: false, message: t("err_not_found") };
  }

  if (clerkUserId === authz.viewer.id && role !== "admin") {
    return { ok: false, message: t("users_err_forbidden_self") };
  }

  const oldRole = (existing.publicMetadata as { role?: string } | undefined)?.role ?? "user";
  if (oldRole === "admin" && role !== "admin") {
    const adminCount = await countAdmins(client);
    if (adminCount <= 1) return { ok: false, message: t("users_err_last_admin") };
  }

  const scopesJson = String(formData.get("scopes") ?? "[]");
  let scopes: RegionPickerInput[] = [];
  try {
    scopes = JSON.parse(scopesJson) as RegionPickerInput[];
  } catch {
    scopes = [];
  }

  const dbRegions = await db.workOrder.groupBy({ by: ["nfmRegion", "subRegion"] });
  const allowedByRegion = new Map<string, Set<string>>();
  for (const r of dbRegions) {
    if (!allowedByRegion.has(r.nfmRegion)) allowedByRegion.set(r.nfmRegion, new Set());
    if (r.subRegion) allowedByRegion.get(r.nfmRegion)!.add(r.subRegion);
  }
  const validScopes: { nfmRegion: string; subRegion: string | null }[] = [];
  if (role === "nfm" || role === "engineer") {
    for (const s of scopes) {
      if (!allowedByRegion.has(s.region)) continue;
      if (s.whole) {
        validScopes.push({ nfmRegion: s.region, subRegion: null });
      } else {
        const subsSet = allowedByRegion.get(s.region)!;
        for (const sub of s.subs ?? []) {
          if (subsSet.has(sub)) validScopes.push({ nfmRegion: s.region, subRegion: sub });
        }
      }
    }
    const seen = new Set<string>();
    const dedup = validScopes.filter((v) => {
      const k = `${v.nfmRegion}||${v.subRegion ?? ""}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (dedup.length === 0) return { ok: false, message: t("users_err_has_regions_needed") };
    validScopes.length = 0;
    validScopes.push(...dedup);
  }

  try {
    await client.users.updateUser(clerkUserId, { firstName, lastName });
    if (oldRole !== role) {
      const merged = { ...(existing.publicMetadata as Record<string, unknown>), role };
      await client.users.updateUserMetadata(clerkUserId, { publicMetadata: merged });
    }
  } catch (e: unknown) {
    if (isRedirectError(e)) throw e;
    const clerkErr = e as { errors?: { longMessage?: string; message?: string }[] };
    const longMsg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message || "";
    console.error("updateUser Clerk error:", e);
    return { ok: false, message: longMsg ? t("users_err_clerk", { msg: longMsg }) : t("save_failed") };
  }

  // Auditor sync
  let auditorSyncFailed = false;
  try {
    if (role === "nfm" && oldRole !== "nfm") {
      await upsertNfmAuditorFromClerk(clerkUserId, firstName, lastName, existing.emailAddresses?.[0]?.emailAddress ?? null);
    } else if (role !== "nfm" && oldRole === "nfm") {
      await setNfmAuditorInactiveByClerkId(clerkUserId);
    } else if (role === "nfm" && oldRole === "nfm") {
      // rename
      const ren = await renameNfmAuditorByClerkId(clerkUserId, firstName, lastName, existing.emailAddresses?.[0]?.emailAddress ?? null);
      if (ren.ok) {
        const updateRecords = String(formData.get("updateAuditorRecords") ?? "") === "on";
        if (updateRecords && ren.oldKey !== ren.newKey) {
          const count = await updateRecordsByExactTokenReplace(ren.oldKey, ren.newName);
          try {
            await db.auditLog.create({
              data: {
                action: "AUDITOR_RECORDS_RENAMED",
                userId: authz.viewer.id,
                userName: authz.viewer.name,
                oldValue: ren.oldName,
                newValue: `${ren.newName} (${count} records)`,
              },
            });
          } catch (e) {
            console.error("audit log failed:", e);
          }
        }
      }
    }
  } catch (e) {
    console.error("auditor sync failed:", e);
    auditorSyncFailed = true;
  }

  try {
    await withDbRetry(async () => {
      await db.userScope.deleteMany({ where: { clerkUserId } });
      if ((role === "nfm" || role === "engineer") && validScopes.length > 0) {
        await db.userScope.createMany({ data: validScopes.map((s) => ({ clerkUserId, nfmRegion: s.nfmRegion, subRegion: s.subRegion })) });
      }
    });
  } catch (e) {
    console.error("updateUser scopes failed:", e);
    return { ok: false, message: t("save_failed") };
  }

  try {
    if (oldRole !== role) {
      await db.auditLog.create({
        data: { action: "ROLE_CHANGED", userId: authz.viewer.id, userName: authz.viewer.name, oldValue: oldRole, newValue: role },
      });
    }
    const scopeSummary =
      role === "admin"
        ? "all"
        : validScopes.map((s) => `${s.nfmRegion}${s.subRegion ? ":" + s.subRegion : "(all)"}`).join(", ").slice(0, 500);
    await db.auditLog.create({
      data: { action: "SCOPES_CHANGED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: scopeSummary },
    });
  } catch (e) {
    console.error("audit log failed:", e);
  }

  revalidatePath("/admin/users");
  if (auditorSyncFailed) return { ok: true, done: "updated_sync_failed", message: t("aud_sync_warn") };
  return { ok: true, done: "updated", message: t("users_saved") };
}
