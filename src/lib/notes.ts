export type NoteItem = {
  n?: number;
  category?: string;
  text: string;
  critical: boolean;
};

export type ParsedNotes = { items: NoteItem[]; critical: number };

function isCritical(text: string): boolean {
  if (/\bcritical\b/i.test(text)) return true;
  if (/[\u062D\u062E\u0631\u0637]/.test(text)) {
    if (/\u062D\u0631\u062C|\u062E\u0637\u064A\u0631|\u062E\u0637\u0631/.test(text)) return true;
  }
  return false;
}

function splitJoined(line: string): string[] {
  if (/\d\s*[-.)–:]/.test(line) && /\s&\s|\s;\s|\s\/\s/.test(line)) {
    const parts = line.split(/\s*(?:&|;|\/)\s+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => /^\d{1,3}\s*[-.)–:]/.test(p))) return parts;
  }
  return [line.trim()].filter(Boolean);
}

function parseCategory(line: string): NoteItem | null {
  const m = line.match(/^([A-Za-z][A-Za-z\s-]{0,29})\s*(?:"([^"]*)"|"([^"]*)"|“([^”]*)”|‘([^’]*)’)\s*$/);
  if (!m) return null;
  const category = m[1].trim();
  const quoted = m[2] ?? m[3] ?? m[4] ?? m[5] ?? "";
  const text = quoted.trim();
  if (!category || !text) return null;
  return { category, text, critical: isCritical(text) };
}

function parseNumbered(line: string): { n: number; text: string } | null {
  const m = line.match(/^\s*(\d{1,3})\s*[-.)–:]\s*(.+)$/s);
  if (!m) return null;
  const n = Number(m[1]);
  const text = m[2].trim();
  if (!text) return null;
  return { n, text };
}

export function splitLongNoteToList(text: string): string[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 120) return null;
  // do not split if it already looks numbered/listed
  if (/^\s*\d{1,3}\s*[-.)–:]/.test(trimmed)) return null;
  const parts: string[] = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "," || ch === ";") {
      const piece = cur.trim();
      if (piece) parts.push(piece);
      cur = "";
      continue;
    }
    if (ch === ".") {
      const next = trimmed[i + 1];
      // split if next is letter (handles "outside.TN") or space + letter
      if (next && /[A-Za-z\u0600-\u06FF]/.test(next)) {
        cur += ".";
        const piece = cur.trim();
        if (piece) parts.push(piece);
        cur = "";
        continue;
      }
      if (next === " " && trimmed[i + 2] && /[A-Za-z\u0600-\u06FF]/.test(trimmed[i + 2])) {
        cur += ".";
        const piece = cur.trim();
        if (piece) parts.push(piece);
        cur = "";
        i++; // skip space
        continue;
      }
    }
    cur += ch;
  }
  const last = cur.trim();
  if (last) parts.push(last);
  if (parts.length < 2) return null;
  // require at least 3 separators worth of splits in effect? check count roughly
  const sepsCount = (trimmed.match(/[,;]/g) || []).length + (trimmed.match(/\.(?=[A-Za-z\u0600-\u06FF])/g) || []).length;
  if (sepsCount < 3) return null;
  const good = parts.filter((p) => p.length >= 2);
  if (good.length < 2) return null;
  return good;
}

export function parseNotes(text: string): ParsedNotes {
  const items: NoteItem[] = [];
  if (!text) return { items, critical: 0 };
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    if (items.length >= 200) break;
    const line = raw.trim();
    if (!line) continue;
    const parts = splitJoined(line);
    for (const part of parts) {
      if (items.length >= 200) break;
      const cat = parseCategory(part);
      if (cat) {
        items.push(cat);
        continue;
      }
      const num = parseNumbered(part);
      if (num) {
        items.push({ n: num.n, text: num.text, critical: isCritical(num.text) });
        continue;
      }
      items.push({ text: part, critical: isCritical(part) });
    }
  }
  const critical = items.filter((i) => i.critical).length;
  return { items, critical };
}
