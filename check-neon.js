const fs = require("fs"), net = require("net"), dns = require("dns").promises;
const env = Object.fromEntries(fs.readFileSync(".env", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
const u = new URL(env.DATABASE_URL);
const port = +(u.port || 5432);
console.log("host:", u.hostname, "| port:", port, "| url options:", [...u.searchParams.keys()].join(",") || "(none)");

(async () => {
  try { console.log("1 DNS ok:", (await dns.lookup(u.hostname, { all: true })).map((x) => x.address).join(" ")); }
  catch (e) { return console.log("1 DNS FAIL:", e.code); }

  const t0 = Date.now();
  const s = net.connect({ host: u.hostname, port });
  s.setTimeout(20000);
  s.on("connect", () => {
    console.log("2 TCP connected in", Date.now() - t0, "ms");
    s.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47])); // Postgres "SSLRequest"
  });
  s.on("data", (d) => {
    console.log("3 Postgres answered:", d[0] === 83 ? "S  (server is awake and speaking Postgres)" : "unexpected byte " + d[0], "after", Date.now() - t0, "ms");
    s.destroy();
  });
  s.on("timeout", () => { console.log("3 NO ANSWER in 20s: TCP opens but the Postgres handshake never comes back"); s.destroy(); });
  s.on("error", (e) => console.log("2 TCP FAIL:", e.code));
})();