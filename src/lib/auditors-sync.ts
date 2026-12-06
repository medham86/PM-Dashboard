import { clerkClient } from "@clerk/nextjs/server";
import { db } from "./db";
import { displayNameOf, nameKeyOf, normalizeName, splitAuditors, joinAuditors } from "./auditors";

export type AuditorRow = {
  id: number;
  clerkUserId: string | null;
  name: string;
  nameKey: string;
  active: boolean;
  source: string;
};

export async function upsertNfmAuditorFromClerk(clerkUserId: string, firstName: string | null, lastName: string | null, email: string | null) {
  const name = displayNameOf(firstName, lastName, email);
  const key = nameKeyOf(name);
  // collision: if another active account/manual has same key with different id, append email prefix
  let finalName = name;
  let finalKey = key;
  const conflict = await db.nfmAuditor.findFirst({
    where: { nameKey: key, NOT: { clerkUserId } },
    select: { id: true, clerkUserId: true },
  });
  if (conflict) {
    const prefix = (email ?? "").split("@")[0]?.trim() || clerkUserId.slice(0, 6);
    finalName = `${name} (${prefix})`;
    finalKey = nameKeyOf(finalName);
  }
  await db.nfmAuditor.upsert({
    where: { clerkUserId },
    create: { clerkUserId, name: finalName, nameKey: finalKey, active: true, source: "account" },
    update: { name: finalName, nameKey: finalKey, active: true, source: "account" },
  });
}

export async function setNfmAuditorInactiveByClerkId(clerkUserId: string) {
  await db.nfmAuditor.updateMany({
    where: { clerkUserId },
    data: { active: false },
  });
}

export async function setNfmAuditorActiveForClerkId(clerkUserId: string, active: boolean) {
  await db.nfmAuditor.updateMany({
    where: { clerkUserId },
    data: { active },
  });
}

export async function setNfmAuditorDeletedByClerkId(clerkUserId: string) {
  await db.nfmAuditor.updateMany({
    where: { clerkUserId },
    data: { active: false, clerkUserId: null },
  });
}

export async function renameNfmAuditorByClerkId(clerkUserId: string, firstName: string | null, lastName: string | null, email: string | null) {
  const existing = await db.nfmAuditor.findFirst({ where: { clerkUserId } });
  if (!existing) return { ok: false as const, message: "no_auditor" };
  const newName = displayNameOf(firstName, lastName, email);
  const newKey = nameKeyOf(newName);
  let finalName = newName;
  let finalKey = newKey;
  const conflict = await db.nfmAuditor.findFirst({
    where: { nameKey: newKey, NOT: { clerkUserId } },
    select: { id: true },
  });
  if (conflict) {
    const prefix = (email ?? "").split("@")[0]?.trim() || clerkUserId.slice(0, 6);
    finalName = `${newName} (${prefix})`;
    finalKey = nameKeyOf(finalName);
  }
  await db.nfmAuditor.update({ where: { id: existing.id }, data: { name: finalName, nameKey: finalKey } });
  return { ok: true as const, oldName: existing.name, oldKey: existing.nameKey, newName: finalName, newKey: finalKey };
}

export async function updateRecordsByExactTokenReplace(oldKey: string, newName: string) {
  // Find WOs that contain the old token (by scanning all non-null; for safety, do in batches)
  const wos = await db.workOrder.findMany({
    where: { nfmAuditor: { not: null } },
    select: { id: true, nfmAuditor: true },
  });
  let changed = 0;
  for (const wo of wos) {
    const tokens = splitAuditors(wo.nfmAuditor);
    const keys = tokens.map((t) => nameKeyOf(t));
    if (!keys.includes(oldKey)) continue;
    const newTokens = tokens.map((t) => (nameKeyOf(t) === oldKey ? newName : t));
    const newJoined = joinAuditors(newTokens);
    if (newJoined !== (wo.nfmAuditor ?? "")) {
      await db.workOrder.update({ where: { id: wo.id }, data: { nfmAuditor: newJoined || null } });
      changed++;
    }
  }
  return changed;
}

export async function syncAllNfmFromClerk() {
  const client = await clerkClient();
  let offset = 0;
  const limit = 50;
  let added = 0;
  let updated = 0;
  let deactivated = 0;
  const seenNfmIds = new Set<string>();

  for (;;) {
    const res = await client.users.getUserList({ limit, offset, orderBy: "-created_at" });
    const data = res.data ?? [];
    for (const u of data) {
      const role = (u.publicMetadata as { role?: string } | undefined)?.role;
      const email = u.emailAddresses?.[0]?.emailAddress ?? null;
      if (role === "nfm" && !u.banned) {
        seenNfmIds.add(u.id);
        const existing = await db.nfmAuditor.findFirst({ where: { clerkUserId: u.id } });
        try {
          await upsertNfmAuditorFromClerk(u.id, u.firstName, u.lastName, email);
          if (existing) updated++;
          else added++;
        } catch (e) {
          console.error("sync upsert failed for", u.id, e);
        }
      } else {
        // deactivate if was nfm auditor
        const existing = await db.nfmAuditor.findFirst({ where: { clerkUserId: u.id, active: true } });
        if (existing) {
          await setNfmAuditorInactiveByClerkId(u.id);
          deactivated++;
        }
      }
    }
    if (data.length < limit) break;
    offset += limit;
    if (offset > 5000) break;
  }
  return { added, updated, deactivated };
}
