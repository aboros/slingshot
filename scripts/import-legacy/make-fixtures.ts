// Regenerates the anonymised golden fixtures in tests/fixtures/tomzoon/ from a
// local, read-only clone of the old app. Run once by hand (the output is
// committed); it is not part of the test run. `roundPoints` in golden.json were
// added once from the old evaluation page (koronkent), as an independent check
// of the old code's results (all 31 matched); this script does not regenerate them.
//
//   node scripts/import-legacy/make-fixtures.ts <old-app-clone-dir>
//
// It evaluates the OLD app's own scoring code (baseStats, soInfo, ranked, ...
// copied verbatim out of index.html at run time) headlessly against the
// export, and stores NUMBERS ONLY, keyed by legacy_id. Names are replaced by
// placeholders; nothing personal is written.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const dir = process.argv[2];
if (!dir) {
  console.error(
    "Usage: node scripts/import-legacy/make-fixtures.ts <old-app-clone-dir>",
  );
  process.exit(2);
}
const html = readFileSync(join(dir, "index.html"), "utf8");
const players = JSON.parse(readFileSync(join(dir, "jatekosok.json"), "utf8"));
const file = "2026-11-07_Tomzoon_kupa";
const t = JSON.parse(
  readFileSync(join(dir, "eredmenyek", `${file}.json`), "utf8"),
);

// Pull the old function sources out of index.html (one per line start).
const names = [
  "P",
  "resOf",
  "rn",
  "totR",
  "lineOf",
  "mult",
  "PT",
  "baseStats",
  "stats",
  "recValid",
  "recDone",
  "soLine",
  "soPtsOf",
  "soInfo",
  "ranked",
];
let code = "";
for (const n of names) {
  const start = html.search(new RegExp(`^function ${n}\\(`, "m"));
  if (start < 0) throw new Error(`function ${n} not found in the old app`);
  // Take balanced braces from the first "{" after the signature.
  let i = html.indexOf("{", start);
  let depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) break;
  }
  code += html.slice(start, i + 1) + "\n";
}
const ctx = vm.createContext({ cfg: { periods: 1, rounds: 0, ...t.cfg } });
ctx.cfg.rounds = Math.max(...Object.values<number>(t.cfg.rc));
vm.runInContext(code, ctx);

const run = (expr: string) => vm.runInContext(expr, ctx);
const pidOf = new Map<number, number>(
  t.cfg.roster.map((r: { id: number; pid: number }) => [r.id, r.pid]),
);
const golden: Record<string, unknown> = {};
for (const cat of ["F", "B", "C"]) {
  const list = t.cfg.roster.filter((r: { cat: string }) => r.cat === cat);
  ctx.__list = list;
  const ranked = run("ranked(__list)") as {
    p: { id: number };
    s: { tot: number; hits: number; shots: number; rounds: number; so: number };
    rank: number;
  }[];
  for (const x of ranked) {
    golden[String(pidOf.get(x.p.id))] = {
      category: { F: "women", B: "men", C: "kids" }[cat],
      points: x.s.tot,
      hits: x.s.hits,
      shots: x.s.shots,
      roundsFinished: x.s.rounds,
      shootoffPoints: x.s.so,
      rank: x.rank,
    };
  }
}

// Anonymise: neutral names, no venue; ids and numbers kept.
const anonPlayers = {
  ...players,
  players: players.players.map(
    (p: { id: number; cat: string; flag: string }) => ({
      id: p.id,
      name: p.cat === "C" ? `Kid ${p.id}` : `Player ${p.id}`,
      cat: p.cat,
      flag: p.flag,
    }),
  ),
};
const anonTournament = {
  ...t,
  name: "Golden fixture tournament",
  venue: "Test venue",
  cfg: {
    ...t.cfg,
    roster: t.cfg.roster.map((r: { id: number; cat: string; pid: number }) => ({
      id: r.id,
      cat: r.cat,
      pid: r.pid,
      name: `Player ${r.pid}`,
    })),
  },
};
const out = join("tests", "fixtures", "tomzoon");
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, "players.json"),
  JSON.stringify(anonPlayers, null, 1) + "\n",
);
writeFileSync(
  join(out, "tournament.json"),
  JSON.stringify(anonTournament, null, 1) + "\n",
);
writeFileSync(join(out, "golden.json"), JSON.stringify(golden, null, 1) + "\n");
console.log(
  `Wrote fixtures for ${Object.keys(golden).length} ranked shooters to ${out}`,
);
