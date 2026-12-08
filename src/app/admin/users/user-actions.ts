"use server";

import { isRedirectError } from "next/dist/client/components/redirect-error";
import { clerkClient } from "@clerk/nextjs/server";
import { db, withDbRetry } from "@/lib/db";
import { getViewerOrNull } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { setNfmAuditorActiveForClerkId, setNfmAuditorDeletedByClerkId } from "@/lib/auditors-sync";

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

async function requireAdminAction() {
  const v = await getViewerOrNull();
  if (!v || v.role !== "admin") return { ok: false as const, message: (await getT()).t("err_forbidden") };
  return { ok: true as const, viewer: v };
}

async function countAdmins(client: Awaited<ReturnType<typeof clerkClient>>) {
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
    if (offset > 2000) break;
  }
  return admins;
}

export async function setUserDisabledAction(clerkUserId: string, disabled: boolean): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  if (clerkUserId === authz.viewer.id) return { ok: false, message: t("users_err_forbidden_self") };

  const client = await clerkClient();
  let user;
  try {
    user = await client.users.getUser(clerkUserId);
  } catch {
    return { ok: false, message: t("err_not_found") };
  }
  const role = (user.publicMetadata as { role?: string } | undefined)?.role ?? "user";
  if (role === "admin" && disabled) {
    const adminCount = await countAdmins(client);
    if (adminCount <= 1) return { ok: false, message: t("users_err_last_admin") };
  }

  try {
    if (disabled) await client.users.banUser(clerkUserId);
    else await client.users.unbanUser(clerkUserId);
  } catch (e: unknown) {
    if (isRedirectError(e)) throw e;
    const clerkErr = e as { errors?: { longMessage?: string; message?: string }[] };
    const longMsg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message || "";
    console.error("ban/unban error:", e);
    return { ok: false, message: longMsg ? t("users_err_clerk", { msg: longMsg }) : t("save_failed") };
  }
  // sync auditor active
  try {
    if (role === "nfm") await setNfmAuditorActiveForClerkId(clerkUserId, !disabled);
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("auditor sync failed:", e);
  }

  try {
    await db.auditLog.create({
      data: {
        action: disabled ? "USER_DISABLED" : "USER_ENABLED",
        userId: authz.viewer.id,
        userName: authz.viewer.name,
        newValue: clerkUserId,
      },
    });
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("audit log failed:", e);
  }

  return { ok: true };
}

export async function deleteUserAction(clerkUserId: string): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  if (clerkUserId === authz.viewer.id) return { ok: false, message: t("users_err_forbidden_self") };

  const client = await clerkClient();
  let user;
  try {
    user = await client.users.getUser(clerkUserId);
  } catch {
    return { ok: false, message: t("err_not_found") };
  }
  const role = (user.publicMetadata as { role?: string } | undefined)?.role ?? "user";
  if (role === "admin") {
    const adminCount = await countAdmins(client);
    if (adminCount <= 1) return { ok: false, message: t("users_err_last_admin") };
  }

  try {
    await withDbRetry(async () => {
      await db.workOrder.updateMany({ where: { technicianId: clerkUserId }, data: { technicianId: null } });
      await db.userScope.deleteMany({ where: { clerkUserId } });
    });
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("delete user cleanup db failed:", e);
    return { ok: false, message: t("save_failed") };
  }

  try {
    await client.users.deleteUser(clerkUserId);
  } catch (e: unknown) {
    if (isRedirectError(e)) throw e;
    const clerkErr = e as { errors?: { longMessage?: string; message?: string }[] };
    const longMsg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message || "";
    console.error("deleteUser Clerk error:", e);
    return { ok: false, message: longMsg ? t("users_err_clerk", { msg: longMsg }) : t("save_failed") };
  }
  try {
    await setNfmAuditorDeletedByClerkId(clerkUserId);
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("auditor sync failed:", e);
  }

  try {
    await db.auditLog.create({
      data: { action: "USER_DELETED", userId: authz.viewer.id, userName: authz.viewer.name, newValue: clerkUserId },
    });
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("audit log failed:", e);
  }

  return { ok: true };
}

export async function setUserPasswordAction(clerkUserId: string, newPassword: string): Promise<ActionResult> {
  const { t } = await getT();
  const authz = await requireAdminAction();
  if (!authz.ok) return authz;
  if (newPassword.length < 10) return { ok: false, message: t("users_err_pw_len") };

  const client = await clerkClient();
  try {
    await client.users.updateUser(clerkUserId, { password: newPassword });
  } catch (e: unknown) {
    if (isRedirectError(e)) throw e;
    const clerkErr = e as { errors?: { longMessage?: string; message?: string }[] };
    const longMsg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message || "";
    console.error("set password error:", e);
    return { ok: false, message: longMsg || t("users_err_pw_weak") };
  }

  try {
    await db.auditLog.create({
      data: { action: "USER_PASSWORD_SET", userId: authz.viewer.id, userName: authz.viewer.name, newValue: clerkUserId },
    });
  } catch (e) {
    if (isRedirectError(e)) throw e;
    console.error("audit log failed:", e);
  }

  return { ok: true };
}
