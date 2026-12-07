const fs = require("fs");
const env = fs.readFileSync(".env", "utf8");
const get = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [, ""])[1].trim().replace(/^"|"$/g, "");
const host = (u) => { try { return new URL(u).hostname; } catch { return null; } };
for (const k of ["DATABASE_URL", "DIRECT_URL"]) {
  const real = host(get(k)), now = host(process.env[k] || "");
  console.log(k.padEnd(13), "real:", real, "| this window:", now ?? "NOT SET",
    now === null ? "  <-- NOT SET: tools fall back to .env = your REAL database" : now === real ? "  <-- SAME as real: DO NOT RUN TESTS" : "  OK, different");
}