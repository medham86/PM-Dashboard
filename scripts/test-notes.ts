import { parseNotes, splitLongNoteToList } from "../src/lib/notes";

type TestCase = { name: string; input: string; assert: (out: ReturnType<typeof parseNotes>) => string | null };

const longComma =
  "cables need arrange on tray ,cables need arrange on tower,A/C ODU cables bad isolation with shelter roxtec,cow eye broken and not working,shelter area need cleanup from in and outside.TN missing dummies,missing duct above door ,power cable door earth not connected,MDB cover not installed,bad installation for humdaity sensor and its cables need arrange on ladder,cables behind TX rack need arrange";

const cases: TestCase[] = [
  {
    name: "pkg + snag sample from screenshot",
    input:
      "1- Solar cell panel need more clean.\n2- Problem with the feeder 2 alarms (it's fault at site).\n3- The cable of one of fans need to secure.",
    assert: (out) => {
      if (out.items.length !== 3) return `expected 3 items, got ${out.items.length}`;
      if (out.critical !== 0) return `expected 0 critical, got ${out.critical}`;
      return null;
    },
  },
  {
    name: "snag 8 lines with 2 critical",
    input:
      "1- Solar cell panel need more clean.\n2- Problem with the feeder 2 alarms (it's fault at site).\n3- The cable of one of fans need to secure.\n4- Earthing for energy meter rack needs to be fixed.\n5- Tighten the bolts of the flaunches in the shelter.\n6- BGDS Maintenance with NFM approval.\n7-Some solar panels broken (critical).\n8-One alarms looped (critical).",
    assert: (out) => {
      if (out.items.length !== 8) return `expected 8 items, got ${out.items.length}`;
      if (out.critical !== 2) return `expected 2 critical, got ${out.critical}`;
      const item7 = out.items.find((i) => i.n === 7);
      const item8 = out.items.find((i) => i.n === 8);
      if (!item7?.critical) return "item 7 should be critical";
      if (!item8?.critical) return "item 8 should be critical";
      return null;
    },
  },
  {
    name: "excel category line",
    input: 'Electrical "Not standard connection"',
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      if (out.items[0].category !== "Electrical") return `expected category Electrical, got ${out.items[0].category}`;
      if (out.items[0].text !== "Not standard connection") return `expected text mismatch, got ${out.items[0].text}`;
      return null;
    },
  },
  {
    name: "& split case",
    input: "1-RSL not matched with SF6. & 2-Cleaning video missing.",
    assert: (out) => {
      if (out.items.length !== 2) return `expected 2, got ${out.items.length}`;
      if (out.items[0].n !== 1 || out.items[1].n !== 2) return "expected n 1 and 2";
      return null;
    },
  },
  {
    name: "arabic critical",
    input: "هناك مشكلة حرجة في الموقع",
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      if (!out.items[0].critical) return "expected critical true for Arabic critical word";
      return null;
    },
  },
  {
    name: "empty/whitespace only",
    input: "   \n\n  ",
    assert: (out) => {
      if (out.items.length !== 0) return `expected 0, got ${out.items.length}`;
      if (out.critical !== 0) return `expected 0 critical, got ${out.critical}`;
      return null;
    },
  },
  {
    name: "3-4 PSU dummy missing",
    input: "3-4 PSU dummy missing.",
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      if (out.items[0].n !== 3) return `expected n 3, got ${out.items[0].n}`;
      if (!out.items[0].text.includes("4 PSU")) return `expected text to contain \"4 PSU\", got \"${out.items[0].text}\"`;
      return null;
    },
  },
  {
    name: "5000 char input",
    input: "A".repeat(5000),
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      if (out.items[0].text.length !== 5000) return `expected length 5000, got ${out.items[0].text.length}`;
      return null;
    },
  },
  {
    name: "html chars preserved",
    input: "1- <tag> & \"ok\"",
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      if (!out.items[0].text.includes("<tag>") || !out.items[0].text.includes("&") || !out.items[0].text.includes('"ok"')) {
        return `text not preserved: ${out.items[0].text}`;
      }
      return null;
    },
  },
  {
    name: "long comma list stays one item by parseNotes, splits to 11 by splitLongNoteToList",
    input: longComma,
    assert: (out) => {
      if (out.items.length !== 1) return `expected parseNotes to keep 1 item, got ${out.items.length}`;
      const parts = splitLongNoteToList(longComma);
      if (!parts) return "expected splitLongNoteToList to return parts";
      if (parts.length !== 11) return `expected 11 parts, got ${parts.length}`;
      if (!parts.some((p) => p.includes("A/C"))) return "expected A/C to be preserved in parts";
      const joined = parts.join(" | ");
      if (!joined.includes("outside") || !joined.includes("TN missing dummies")) {
        return "expected split around 'outside.TN' into outside... and TN missing dummies";
      }
      return null;
    },
  },
  {
    name: "400 char string without spaces",
    input: "A".repeat(400),
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      const parts = splitLongNoteToList("A".repeat(400));
      if (parts !== null) return "expected null for no separators/spaces case";
      return null;
    },
  },
  {
    name: "arabic long text",
    input: "نص طويل بالعربية بدون فواصل كافية للتقسيم لكن يجب أن يبقى كما هو إذا لم تتحقق الشروط",
    assert: (out) => {
      if (out.items.length !== 1) return `expected 1, got ${out.items.length}`;
      return null;
    },
  },
  {
    name: "empty string",
    input: "",
    assert: (out) => {
      if (out.items.length !== 0) return `expected 0, got ${out.items.length}`;
      return null;
    },
  },
];

let failed = 0;
for (const c of cases) {
  const out = parseNotes(c.input);
  const err = c.assert(out);
  if (err) {
    failed++;
    console.log(`FAIL: ${c.name} - ${err}`);
  } else {
    console.log(`PASS: ${c.name}`);
  }
}
if (failed > 0) {
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log("\nAll tests passed");
