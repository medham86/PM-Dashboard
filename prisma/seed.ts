import { PrismaClient, type FinalStatus, type PackageStatus } from "@prisma/client";

const db = new PrismaClient();
const REGIONS: [string, string[]][] = [
  ["Red Sea", ["Hurghada"]], ["Minia", ["Minia"]], ["Qena", ["Qena"]],
  ["Aswan", ["Luxor"]], ["Asyout", ["Asyout"]], ["Sinia", ["Ras Sedr"]],
];
const POWER = ["Commercial - VF", "Commercial - Orange", "Generator - TP Hybrid", "Commercial & SBG"];
const STATUSES: (FinalStatus | null)[] = ["ACCEPTED", "ACCEPTED", "ACCEPTED", "PIPELINE_L1", "PIPELINE_NFM", "REJECTED", null];

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

async function main() {
  for (let i = 1; i <= 60; i++) {
    const code = i % 5 === 0 ? `U${String(700 + i).padStart(4, "0")}` : String(3000 + i);
    const [nfmRegion, subs] = pick(REGIONS);
    const subRegion = pick(subs);
    const power = pick(POWER);
    const finalStatus = pick(STATUSES);
    const data = {
      nfmRegion, subRegion,
      plannedMonth: new Date(Date.UTC(2026, 9 + Math.floor(rnd() * 3), 1)),
      finalStatus,
      packageStatus: (finalStatus ? (finalStatus === "REJECTED" ? "NOK" : "OK") : null) as PackageStatus | null,
      packageWeek: finalStatus ? 27 : null,
    };
    await db.site.upsert({
      where: { code },
      create: { code, nfmRegion, subRegion, priority: pick(["P1", "P2", "P3", "P4"]), siteClass: pick(["LC", "LC", "HC"]), powerType: power, hasGenerator: /generator/i.test(power) },
      update: {},
    });
    const key = `PM:${code}:FY26-27`;
    await db.workOrder.upsert({ where: { key }, create: { key, kind: "PM", fiscalYear: "FY26-27", siteCode: code, ...data }, update: data });
  }
  console.log("Seeded 60 sample sites (FY26-27)");
}
main().finally(() => db.$disconnect());
