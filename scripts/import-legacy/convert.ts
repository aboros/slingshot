// Pure conversion of the old app's exports into the payload of the
// public.import_tournament() database function (PRD 10). No I/O, no names are
// stored here: names come from the files the caller passes in.

export type LegacyCat = "F" | "B" | "C";
const KIND = { F: "women", B: "men", C: "kids" } as const;
const POSITION = { F: 0, B: 1, C: 2 } as const;

export interface LegacyPlayers {
  app?: string;
  kind?: string;
  players: { id: number; name: string; cat: LegacyCat; flag?: string }[];
}

export interface LegacyTournament {
  app?: string;
  name: string;
  date: string;
  venue?: string;
  cfg: {
    roster: { id: number; name: string; cat: LegacyCat; pid?: number }[];
    pts: Record<string, number>;
    ptsC?: Partial<Record<LegacyCat, Record<string, number>>>;
    rc: Partial<Record<LegacyCat, number>>;
    periods?: number;
    rmul: number[];
    wsa: boolean[];
    lineups: Record<string, number[][]>;
    res: Record<string, string[]>;
    so?: {
      ids: number[];
      base: Record<string, number>;
      rounds: Record<string, string>[];
    }[];
  };
}

export interface ImportPayload {
  legacy_key: string;
  name: string;
  event_date: string;
  venue: string | null;
  owner_id: string;
  players: {
    legacy_id: string;
    display_name: string;
    country: string | null;
    is_child: boolean;
  }[];
  categories: {
    kind: "women" | "men" | "kids";
    position: number;
    points: Record<string, number>;
    rounds: {
      n: number;
      line: number[];
      multiplier: number;
      is_wsa: boolean;
    }[];
    entries: {
      legacy_id: string;
      shots: { round: number; position: number; hit: boolean }[];
    }[];
    shootoffs: {
      entries: string[];
      base: Record<string, number>;
      rounds: Record<string, string>[];
    }[];
  }[];
}

export interface ConvertReport {
  players: number;
  entries: number;
  shots: number;
  shootoffs: number;
  /** Legacy ids of children imported with a placeholder name. */
  placeholderChildren: string[];
  /** Legacy ids of children that used a name from the mapping file. */
  mappedChildren: string[];
  warnings: string[];
  /** Anything here stops the import. */
  errors: string[];
}

export interface ConvertInput {
  players: LegacyPlayers;
  tournament: LegacyTournament;
  legacyKey: string;
  ownerId: string;
  /** Optional legacy_id -> public display name for children. */
  childNames?: Record<string, string>;
}

export function convertLegacy(input: ConvertInput): {
  payload: ImportPayload | null;
  report: ConvertReport;
} {
  const { players, tournament, childNames = {} } = input;
  const cfg = tournament.cfg;
  const report: ConvertReport = {
    players: 0,
    entries: 0,
    shots: 0,
    shootoffs: 0,
    placeholderChildren: [],
    mappedChildren: [],
    warnings: [],
    errors: [],
  };
  const fail = (m: string) => report.errors.push(m);

  if (cfg.periods !== undefined && cfg.periods !== 1) {
    fail(`Unsupported cfg.periods = ${cfg.periods} (only 1 is supported)`);
  }

  const byPid = new Map(players.players.map((p) => [p.id, p]));
  const cats = [...new Set(cfg.roster.map((r) => r.cat))].sort(
    (a, b) => POSITION[a] - POSITION[b],
  );

  // Roster id -> legacy id (the player-database id, as text).
  const legacyOf = new Map<number, string>();
  const childIds = new Set<string>();
  for (const r of cfg.roster) {
    if (r.pid === undefined || !byPid.has(r.pid)) {
      fail(
        `Roster entry ${r.id} has no matching player in the player export (pid ${String(r.pid)})`,
      );
      continue;
    }
    const legacy = String(r.pid);
    legacyOf.set(r.id, legacy);
    if (r.cat === "C" || byPid.get(r.pid)!.cat === "C") childIds.add(legacy);
  }

  const playerRows: ImportPayload["players"] = [];
  for (const legacy of new Set(legacyOf.values())) {
    const p = byPid.get(Number(legacy))!;
    const isChild = childIds.has(legacy);
    let display = p.name.trim();
    if (isChild) {
      const mapped = childNames[legacy]?.trim();
      if (mapped) {
        display = mapped;
        report.mappedChildren.push(legacy);
      } else {
        display = `Kid ${legacy}`;
        report.placeholderChildren.push(legacy);
      }
    }
    const flag = (p.flag ?? "").toUpperCase();
    playerRows.push({
      legacy_id: legacy,
      display_name: display,
      country: /^[A-Z]{2}$/.test(flag) ? flag : null,
      is_child: isChild,
    });
  }
  report.players = playerRows.length;

  const categories: ImportPayload["categories"] = [];
  for (const cat of cats) {
    const roster = cfg.roster.filter((r) => r.cat === cat);
    const roundCount = cfg.rc[cat];
    if (!roundCount) {
      fail(`Category ${cat} has players but no round count (cfg.rc)`);
      continue;
    }
    const pts = cfg.ptsC?.[cat] ?? cfg.pts;

    const rounds: ImportPayload["categories"][number]["rounds"] = [];
    for (let i = 0; i < roundCount; i++) {
      const lines = new Map<string, number[]>();
      for (const r of roster) {
        const line = cfg.lineups[String(r.id)]?.[i];
        if (line) lines.set(line.join(","), line);
      }
      if (lines.size === 0) {
        fail(`Category ${cat} round ${i + 1}: no target line recorded`);
        continue;
      }
      if (lines.size > 1) {
        fail(
          `Category ${cat} round ${i + 1}: players have ${lines.size} different target lines ` +
            `(${[...lines.keys()].map((l) => `[${l}]`).join(" vs ")}); not guessing`,
        );
        continue;
      }
      const mul = cfg.rmul[i] ?? 1;
      if (![1, 2, 3].includes(mul))
        fail(`Round ${i + 1}: unsupported multiplier ${mul}`);
      let isWsa = Boolean(cfg.wsa[i]);
      if (isWsa && cat === "C") {
        report.warnings.push(
          `Round ${i + 1} is WSA-flagged but Kids is not a WSA category; flag dropped`,
        );
        isWsa = false;
      }
      rounds.push({
        n: i + 1,
        line: [...lines.values()][0],
        multiplier: mul,
        is_wsa: isWsa,
      });
    }

    const entries: ImportPayload["categories"][number]["entries"] = [];
    for (const r of roster) {
      const legacy = legacyOf.get(r.id);
      if (!legacy) continue;
      const shots: { round: number; position: number; hit: boolean }[] = [];
      (cfg.res[String(r.id)] ?? []).forEach((str, i) => {
        const line = rounds.find((x) => x.n === i + 1)?.line;
        if (!/^[HM]*$/.test(str))
          fail(
            `Entry ${legacy} round ${i + 1}: unexpected characters in "${str}"`,
          );
        if (line && str.length > line.length) {
          fail(
            `Entry ${legacy} round ${i + 1}: ${str.length} shots but the line has ${line.length}`,
          );
        }
        [...str].forEach((ch, p) =>
          shots.push({ round: i + 1, position: p + 1, hit: ch === "H" }),
        );
      });
      if ((cfg.res[String(r.id)] ?? []).length > roundCount) {
        fail(
          `Entry ${legacy}: more result rounds than the category's ${roundCount}`,
        );
      }
      report.shots += shots.length;
      entries.push({ legacy_id: legacy, shots });
    }
    report.entries += entries.length;

    const shootoffs: ImportPayload["categories"][number]["shootoffs"] = [];
    for (const so of (cfg.so ?? []).filter(
      (s) =>
        s.ids.length && cfg.roster.find((r) => r.id === s.ids[0])?.cat === cat,
    )) {
      const ids = so.ids.map((id) => legacyOf.get(id));
      if (ids.some((x) => !x)) {
        fail(`Shoot-off in category ${cat} references an unknown roster id`);
        continue;
      }
      const base: Record<string, number> = {};
      so.ids.forEach((id, i) => (base[ids[i]!] = so.base[String(id)]));
      shootoffs.push({
        entries: ids as string[],
        base,
        rounds: so.rounds.map((rd) =>
          Object.fromEntries(
            so.ids
              .filter((id) => rd[String(id)])
              .map((id) => [legacyOf.get(id)!, rd[String(id)]]),
          ),
        ),
      });
    }
    report.shootoffs += shootoffs.length;

    categories.push({
      kind: KIND[cat],
      position: POSITION[cat],
      points: Object.fromEntries(
        Object.entries(pts).map(([k, v]) => [k, Number(v)]),
      ),
      rounds,
      entries,
      shootoffs,
    });
  }

  if (report.errors.length > 0) return { payload: null, report };
  return {
    payload: {
      legacy_key: input.legacyKey,
      name: tournament.name,
      event_date: tournament.date,
      venue: tournament.venue?.trim() || null,
      owner_id: input.ownerId,
      players: playerRows,
      categories,
    },
    report,
  };
}
