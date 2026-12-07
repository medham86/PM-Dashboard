export function normalizeName(input: string): string {
  return input.normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function nameKeyOf(input: string): string {
  return normalizeName(input).toLocaleLowerCase("en-US");
}

const SPLIT_RE = /[\n,;،/]+/;

export function splitAuditors(input: string | null | undefined): string[] {
  if (!input) return [];
  const parts = input.split(SPLIT_RE).map((p) => normalizeName(p)).filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const k = nameKeyOf(p);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

export function joinAuditors(names: string[]): string {
  return names.map((n) => normalizeName(n)).filter(Boolean).join("\n");
}

export function canonicalize(
  tokens: string[],
  list: { name: string; nameKey: string }[],
): { names: string[]; unknown: string[] } {
  const byKey = new Map(list.map((a) => [a.nameKey, a.name]));
  const names: string[] = [];
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    const norm = normalizeName(t);
    if (!norm) continue;
    const k = nameKeyOf(norm);
    if (seen.has(k)) continue;
    seen.add(k);
    const canon = byKey.get(k);
    if (canon) names.push(canon);
    else unknown.push(norm);
  }
  return { names, unknown };
}

export type ComputeAllowedInput = {
  auditors: { id: number; name: string; nameKey: string; active: boolean; source: "account" | "manual"; clerkUserId: string | null }[];
  scopes: { clerkUserId: string; nfmRegion: string; subRegion: string | null }[];
  record: { nfmRegion: string; subRegion: string | null };
  currentNames: string[];
  showAll?: boolean;
};

export function computeAllowed(input: ComputeAllowedInput): string[] {
  const { auditors, scopes, record, currentNames, showAll } = input;
  const currentKeys = new Set(currentNames.map((n) => nameKeyOf(n)));
  const scopeByClerk = new Map<string, { nfmRegion: string; subRegion: string | null }[]>();
  for (const s of scopes) {
    const arr = scopeByClerk.get(s.clerkUserId) ?? [];
    arr.push({ nfmRegion: s.nfmRegion, subRegion: s.subRegion });
    scopeByClerk.set(s.clerkUserId, arr);
  }
  const allowed = new Set<string>();
  for (const a of auditors) {
    if (!a.active) continue;
    const isCurrent = currentKeys.has(a.nameKey);
    if (a.source === "manual") {
      allowed.add(a.name);
      continue;
    }
    if (showAll) {
      allowed.add(a.name);
      continue;
    }
    if (isCurrent) {
      allowed.add(a.name);
      continue;
    }
    if (!a.clerkUserId) {
      allowed.add(a.name);
      continue;
    }
    const userScopes = scopeByClerk.get(a.clerkUserId) ?? [];
    if (userScopes.length === 0) continue;
    const okScope = userScopes.some((sc) => {
      if (sc.nfmRegion !== record.nfmRegion) return false;
      if (sc.subRegion && sc.subRegion !== record.subRegion) return false;
      return true;
    });
    if (okScope) allowed.add(a.name);
  }
  // always include current/legacy names
  for (const cn of currentNames) allowed.add(cn);
  return [...allowed].sort((a, b) => a.localeCompare(b));
}

export function displayNameOf(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  email: string | null | undefined,
): string {
  const fn = normalizeName(firstName ?? "");
  const ln = normalizeName(lastName ?? "");
  const full = [fn, ln].filter(Boolean).join(" ").trim();
  if (full) return full;
  const em = (email ?? "").trim();
  const local = em.split("@")[0]?.trim();
  return local || em || "NFM User";
}
