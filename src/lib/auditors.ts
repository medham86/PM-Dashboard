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
