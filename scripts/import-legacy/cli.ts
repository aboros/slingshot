// One-time legacy import (PRD 10). Run by an admin against a Supabase project.
//
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/import-legacy/cli.ts \
//     --players path/to/jatekosok.json \
//     --tournament path/to/eredmenyek/2026-11-07_Tomzoon_kupa.json \
//     --owner <user uuid> [--children-map map.json] [--dry-run]
//
// The service-role key is read from the shell environment only. See README.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { convertLegacy } from "./convert.ts";

const { values } = parseArgs({
  options: {
    players: { type: "string" },
    tournament: { type: "string" },
    owner: { type: "string" },
    "children-map": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});

const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));

if (!values.players || !values.tournament || !values.owner) {
  console.error(
    "Usage: node scripts/import-legacy/cli.ts --players <jatekosok.json> --tournament <export.json> --owner <user uuid> [--children-map <file>] [--dry-run]",
  );
  process.exit(2);
}

const { payload, report } = convertLegacy({
  players: readJson(values.players),
  tournament: readJson(values.tournament),
  legacyKey: basename(values.tournament, ".json"),
  ownerId: values.owner,
  childNames: values["children-map"] ? readJson(values["children-map"]) : {},
});

// The report never prints names.
console.log(
  `Players: ${report.players}  Entries: ${report.entries}  Shots: ${report.shots}  Shoot-offs: ${report.shootoffs}`,
);
for (const w of report.warnings) console.log(`WARNING: ${w}`);
if (report.placeholderChildren.length > 0) {
  console.log(
    `Children with a placeholder name (rename them in the player screen before the tournament is public): ` +
      report.placeholderChildren.map((id) => `Kid ${id}`).join(", "),
  );
}
if (report.mappedChildren.length > 0)
  console.log(
    `Children named from the mapping file: ${report.mappedChildren.length}`,
  );

if (!payload) {
  console.error("\nNOT IMPORTED. Problems found:");
  for (const e of report.errors) console.error(`  - ${e}`);
  process.exit(1);
}
if (values["dry-run"]) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error(
    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell environment.",
  );
  process.exit(2);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.rpc("import_tournament", { payload });
if (error) {
  console.error(`Import failed (nothing was written): ${error.message}`);
  process.exit(1);
}
console.log(JSON.stringify(data, null, 2));
