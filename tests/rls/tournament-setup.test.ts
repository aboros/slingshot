// M3: approval request, category/rules helpers, duplicate, scorer lookup.
import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  advance,
  createEntry,
  createUser,
  failure,
  setupTournament,
  type TestUser,
} from "./helpers";

let boss: TestUser;
let org: TestUser;
let other: TestUser;
let nobody: TestUser;

beforeAll(async () => {
  boss = await createUser("m3-boss", { admin: true });
  org = await createUser("m3-org", { organiser: true });
  other = await createUser("m3-other", { organiser: true });
  nobody = await createUser("m3-nobody");
});

const newDraft = async (owner: TestUser) => {
  const { data, error } = await owner.client
    .from("tournaments")
    .insert({
      name: `M3 ${crypto.randomUUID()}`,
      event_date: "2026-12-01",
      owner_id: owner.id,
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id as string;
};

describe("request_approval", () => {
  it("the owner can request and withdraw approval; the flag is cleared when the tournament leaves Draft", async () => {
    const s = await setupTournament(org);
    expect(
      (
        await org.client.rpc("request_approval", {
          p_tournament: s.tournamentId,
        })
      ).error,
    ).toBeNull();
    const flag = async () =>
      (
        await admin
          .from("tournaments")
          .select("approval_requested_at")
          .eq("id", s.tournamentId)
          .single()
      ).data!.approval_requested_at;
    expect(await flag()).not.toBeNull();
    expect(
      (
        await org.client.rpc("request_approval", {
          p_tournament: s.tournamentId,
          p_requested: false,
        })
      ).error,
    ).toBeNull();
    expect(await flag()).toBeNull();
    await org.client.rpc("request_approval", { p_tournament: s.tournamentId });
    await advance(s.tournamentId, "open");
    expect(await flag()).toBeNull();
  });

  it("is refused without rules, for other organisers, for non-Draft tournaments and for users", async () => {
    const empty = await newDraft(org);
    expect(
      failure(
        await org.client.rpc("request_approval", { p_tournament: empty }),
      ),
    ).toMatch(/no_rules/);
    const s = await setupTournament(org);
    // Another organiser cannot even see the Draft, so the update touches nothing.
    expect(
      failure(
        await other.client.rpc("request_approval", {
          p_tournament: s.tournamentId,
        }),
      ),
    ).toMatch(/not_draft|forbidden/);
    expect(
      failure(
        await nobody.client.rpc("request_approval", {
          p_tournament: s.tournamentId,
        }),
      ),
    ).toMatch(/not_draft|forbidden/);
    await advance(s.tournamentId, "open");
    expect(
      failure(
        await org.client.rpc("request_approval", {
          p_tournament: s.tournamentId,
        }),
      ),
    ).toMatch(/not_draft/);
  });

  it("the owner cannot approve their own tournament; an admin can", async () => {
    const s = await setupTournament(org);
    await org.client.rpc("request_approval", { p_tournament: s.tournamentId });
    expect(
      failure(
        await org.client
          .from("tournaments")
          .update({ status: "open" })
          .eq("id", s.tournamentId),
      ),
    ).toMatch(/admin can approve/);
    expect(
      (
        await boss.client
          .from("tournaments")
          .update({ status: "open" })
          .eq("id", s.tournamentId)
      ).error,
    ).toBeNull();
  });
});

describe("add_category and set_category_rules", () => {
  it("adds a category with the starting rules, generic at most once, custom with a name", async () => {
    const t = await newDraft(org);
    const men = await org.client.rpc("add_category", {
      p_tournament: t,
      p_kind: "men",
    });
    expect(men.error).toBeNull();
    expect(
      (
        await admin
          .from("category_points")
          .select("points")
          .eq("category_id", men.data)
          .eq("target_type", 3)
          .single()
      ).data!.points,
    ).toBe(15);
    const rounds = (
      await admin.from("rounds").select("*").eq("category_id", men.data)
    ).data!;
    expect(rounds).toHaveLength(1);
    expect(rounds[0]).toMatchObject({
      target_line: [8, 7, 6, 5, 4],
      multiplier: 1,
      is_wsa: false,
    });
    expect(
      failure(
        await org.client.rpc("add_category", {
          p_tournament: t,
          p_kind: "men",
        }),
      ),
    ).toMatch(/duplicate|unique|categories_generic_once/);
    expect(
      (
        await org.client.rpc("add_category", {
          p_tournament: t,
          p_name: "Long range",
        })
      ).error,
    ).toBeNull();
    expect(
      failure(await org.client.rpc("add_category", { p_tournament: t })),
    ).toBeTruthy();
    expect(
      failure(
        await other.client.rpc("add_category", {
          p_tournament: t,
          p_kind: "women",
        }),
      ),
    ).toBeTruthy();
  });

  it("replaces rounds and points atomically, and enforces the WSA rule", async () => {
    const t = await newDraft(org);
    const men = (
      await org.client.rpc("add_category", { p_tournament: t, p_kind: "men" })
    ).data;
    const kids = (
      await org.client.rpc("add_category", { p_tournament: t, p_kind: "kids" })
    ).data;
    const rounds = [
      { line: [8, 7], multiplier: 1, is_wsa: false },
      { line: [4, 4, 4], multiplier: 2, is_wsa: true },
      { line: [101, 3], multiplier: 3, is_wsa: false },
    ];
    expect(
      (
        await org.client.rpc("set_category_rules", {
          p_category: men,
          p_points: { "3": 20, "8": 1 },
          p_rounds: rounds,
        })
      ).error,
    ).toBeNull();
    const got = (
      await admin
        .from("rounds")
        .select("round_number, target_line, multiplier, is_wsa")
        .eq("category_id", men)
        .order("round_number")
    ).data!;
    expect(got).toEqual([
      { round_number: 1, target_line: [8, 7], multiplier: 1, is_wsa: false },
      { round_number: 2, target_line: [4, 4, 4], multiplier: 2, is_wsa: true },
      { round_number: 3, target_line: [101, 3], multiplier: 3, is_wsa: false },
    ]);
    expect(
      (
        await admin
          .from("category_points")
          .select("target_type, points")
          .eq("category_id", men)
          .order("target_type")
      ).data,
    ).toEqual([
      { target_type: 3, points: 20 },
      { target_type: 8, points: 1 },
    ]);
    // Shrinking removes the extra rounds.
    await org.client.rpc("set_category_rules", {
      p_category: men,
      p_points: { "3": 20 },
      p_rounds: rounds.slice(0, 1),
    });
    expect(
      (await admin.from("rounds").select("round_number").eq("category_id", men))
        .data,
    ).toHaveLength(1);

    // WSA is refused in Kids, invalid lines/multipliers are refused, nothing half-applied.
    expect(
      failure(
        await org.client.rpc("set_category_rules", {
          p_category: kids,
          p_points: { "3": 1 },
          p_rounds: [{ line: [8], multiplier: 1, is_wsa: true }],
        }),
      ),
    ).toMatch(/WSA/);
    expect(
      failure(
        await org.client.rpc("set_category_rules", {
          p_category: men,
          p_points: { "3": 1 },
          p_rounds: [{ line: [9], multiplier: 1 }],
        }),
      ),
    ).toBeTruthy();
    expect(
      failure(
        await org.client.rpc("set_category_rules", {
          p_category: men,
          p_points: { "3": 1 },
          p_rounds: [{ line: [8], multiplier: 4 }],
        }),
      ),
    ).toBeTruthy();
    expect(
      failure(
        await org.client.rpc("set_category_rules", {
          p_category: men,
          p_points: {},
          p_rounds: [],
        }),
      ),
    ).toMatch(/no_rounds/);
    expect(
      (
        await admin
          .from("category_points")
          .select("points")
          .eq("category_id", men)
      ).data,
    ).toEqual([{ points: 20 }]);
    // Another organiser cannot see or change them.
    expect(
      failure(
        await other.client.rpc("set_category_rules", {
          p_category: men,
          p_points: { "3": 5 },
          p_rounds: rounds,
        }),
      ),
    ).toBeTruthy();
  });

  it("locks the rules once Live for organisers; an admin can still change them", async () => {
    const s = await setupTournament(org);
    await advance(s.tournamentId, "live");
    const args = {
      p_category: s.menId,
      p_points: { "3": 1 },
      p_rounds: [{ line: [8], multiplier: 1 }],
    };
    expect(failure(await org.client.rpc("set_category_rules", args))).toMatch(
      /locked/i,
    );
    expect(
      (await boss.client.rpc("set_category_rules", args)).error,
    ).toBeNull();
    const { data } = await admin
      .from("audit_log")
      .select("actor")
      .eq("tournament_id", s.tournamentId)
      .eq("table_name", "category_points");
    expect(data!.some((r) => r.actor === boss.id)).toBe(true);
  });
});

describe("duplicate_tournament", () => {
  it("copies categories, points and rounds but no entries, scorers or shots", async () => {
    const s = await setupTournament(org);
    await createEntry(s.tournamentId, s.menId);
    await admin
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: nobody.id });
    const { data: copy, error } = await org.client.rpc("duplicate_tournament", {
      p_source: s.tournamentId,
      p_name: "Copy",
      p_date: "2027-01-01",
    });
    expect(error).toBeNull();
    const t = (
      await admin.from("tournaments").select("*").eq("id", copy).single()
    ).data!;
    expect(t).toMatchObject({
      name: "Copy",
      event_date: "2027-01-01",
      owner_id: org.id,
      status: "draft",
      legacy_key: null,
    });
    const cats = (
      await admin
        .from("categories")
        .select("id, kind, name")
        .eq("tournament_id", copy)
    ).data!;
    expect(cats.map((c) => c.kind ?? c.name).sort()).toEqual(
      ["Long range", "kids", "men"].sort(),
    );
    for (const c of cats) {
      expect(
        (
          await admin
            .from("rounds")
            .select("round_number")
            .eq("category_id", c.id)
        ).data,
      ).toHaveLength(2);
      expect(
        (
          await admin
            .from("category_points")
            .select("target_type")
            .eq("category_id", c.id)
        ).data!.length,
      ).toBeGreaterThan(0);
    }
    expect(
      (await admin.from("entries").select("id").eq("tournament_id", copy)).data,
    ).toEqual([]);
    expect(
      (
        await admin
          .from("tournament_scorers")
          .select("user_id")
          .eq("tournament_id", copy)
      ).data,
    ).toEqual([]);
  });

  it("cannot copy a Draft the caller cannot see, and plain users cannot create tournaments", async () => {
    const s = await setupTournament(org);
    expect(
      failure(
        await other.client.rpc("duplicate_tournament", {
          p_source: s.tournamentId,
          p_name: "X",
          p_date: "2027-01-01",
        }),
      ),
    ).toMatch(/tournament_not_found/);
    expect(
      failure(
        await nobody.client.rpc("duplicate_tournament", {
          p_source: s.tournamentId,
          p_name: "X",
          p_date: "2027-01-01",
        }),
      ),
    ).toBeTruthy();
    await advance(s.tournamentId, "open");
    expect(
      (
        await other.client.rpc("duplicate_tournament", {
          p_source: s.tournamentId,
          p_name: "Y",
          p_date: "2027-01-01",
        })
      ).error,
    ).toBeNull();
  });
});

describe("scorer lookup", () => {
  it("finds a user by exact email (case-insensitive) for organisers only", async () => {
    const u = await createUser("m3-scorer");
    const found = await org.client.rpc("find_user_by_email", {
      p_email: u.email.toUpperCase(),
    });
    expect(found.data).toEqual([{ id: u.id, display_name: null }]);
    expect(
      (
        await org.client.rpc("find_user_by_email", {
          p_email: u.email.slice(0, 8),
        })
      ).data,
    ).toEqual([]);
    expect(
      failure(
        await nobody.client.rpc("find_user_by_email", { p_email: u.email }),
      ),
    ).toMatch(/organiser_only/);
  });

  it("lists scorer names only to the tournament's manager", async () => {
    const s = await setupTournament(org);
    const u = await createUser("m3-scorer2");
    expect(
      (
        await org.client
          .from("tournament_scorers")
          .insert({ tournament_id: s.tournamentId, user_id: u.id })
      ).error,
    ).toBeNull();
    expect(
      (
        await org.client.rpc("tournament_scorer_names", {
          p_tournament: s.tournamentId,
        })
      ).data,
    ).toHaveLength(1);
    expect(
      failure(
        await other.client.rpc("tournament_scorer_names", {
          p_tournament: s.tournamentId,
        }),
      ),
    ).toMatch(/forbidden/);
    expect(
      failure(
        await other.client
          .from("tournament_scorers")
          .insert({ tournament_id: s.tournamentId, user_id: nobody.id }),
      ),
    ).toBeTruthy();
  });

  it("falls back to the player's name for a scorer without a profile name, and lets organisers find account players", async () => {
    const s = await setupTournament(org);
    const u = await createUser("m3-scorer3");
    const name = `Linked ${crypto.randomUUID().slice(0, 8)}`;
    await admin.from("players").insert({ display_name: name, user_id: u.id });
    await org.client
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: u.id });
    expect(
      (
        await org.client.rpc("tournament_scorer_names", {
          p_tournament: s.tournamentId,
        })
      ).data,
    ).toEqual([{ user_id: u.id, display_name: name }]);

    // The Add scorer search reads account players under RLS.
    const read = (who: typeof org) =>
      who.client.from("players").select("user_id").eq("display_name", name);
    expect((await read(org)).data).toEqual([{ user_id: u.id }]);
    expect((await read(nobody)).data).toEqual([]);
  });
});

describe("entries are locked after Start", () => {
  it("nobody, not even an admin, can add or remove an entry once Live", async () => {
    const s = await setupTournament(org);
    const entry = await createEntry(s.tournamentId, s.menId);
    await advance(s.tournamentId, "live");
    const player = (
      await admin
        .from("players")
        .insert({ display_name: "Late" })
        .select("id")
        .single()
    ).data!.id;
    for (const c of [org, boss]) {
      expect(
        failure(
          await c.client.from("entries").insert({
            tournament_id: s.tournamentId,
            category_id: s.menId,
            player_id: player,
          }),
        ),
      ).toMatch(/entries_locked/);
      expect(
        failure(await c.client.from("entries").delete().eq("id", entry)),
      ).toMatch(/entries_locked/);
    }
  });
});

describe("copy_category_rules and add_category with a source (#18)", () => {
  const setupMen = async (owner: TestUser) => {
    const t = await newDraft(owner);
    const men = (
      await owner.client.rpc("add_category", { p_tournament: t, p_kind: "men" })
    ).data as string;
    expect(
      (
        await owner.client.rpc("set_category_rules", {
          p_category: men,
          p_points: { "3": 20, "8": 1 },
          p_rounds: [
            { line: [8, 7], multiplier: 1, is_wsa: true },
            { line: [4, 4, 4], multiplier: 2, is_wsa: true },
            { line: [101, 3], multiplier: 3, is_wsa: false },
          ],
        })
      ).error,
    ).toBeNull();
    return { t, men };
  };

  it("copies rounds and points, keeps the WSA flags for Women, and is a copy not a link", async () => {
    const { t, men } = await setupMen(org);
    const women = (
      await org.client.rpc("add_category", {
        p_tournament: t,
        p_kind: "women",
        p_copy_from: men,
      })
    ).data as string;
    const rounds = (
      await admin
        .from("rounds")
        .select("round_number, target_line, multiplier, is_wsa")
        .eq("category_id", women)
        .order("round_number")
    ).data!;
    expect(rounds).toEqual([
      { round_number: 1, target_line: [8, 7], multiplier: 1, is_wsa: true },
      { round_number: 2, target_line: [4, 4, 4], multiplier: 2, is_wsa: true },
      { round_number: 3, target_line: [101, 3], multiplier: 3, is_wsa: false },
    ]);
    const points = (
      await admin
        .from("category_points")
        .select("target_type, points")
        .eq("category_id", women)
        .order("target_type")
    ).data!;
    expect(points).toEqual([
      { target_type: 3, points: 20 },
      { target_type: 8, points: 1 },
    ]);
    // Editing the copy leaves the source alone.
    await org.client.rpc("set_category_rules", {
      p_category: women,
      p_points: { "3": 5 },
      p_rounds: [{ line: [3], multiplier: 1, is_wsa: false }],
    });
    expect(
      (await admin.from("rounds").select("round_number").eq("category_id", men))
        .data,
    ).toHaveLength(3);
  });

  it("copies into an existing category, shortening it, and drops WSA flags for Kids and custom", async () => {
    const { t, men } = await setupMen(org);
    const kids = (
      await org.client.rpc("add_category", { p_tournament: t, p_kind: "kids" })
    ).data as string;
    expect(
      (
        await org.client.rpc("copy_category_rules", {
          p_from: men,
          p_to: kids,
        })
      ).error,
    ).toBeNull();
    const rounds = (
      await admin
        .from("rounds")
        .select("round_number, is_wsa")
        .eq("category_id", kids)
        .order("round_number")
    ).data!;
    expect(rounds).toEqual([
      { round_number: 1, is_wsa: false },
      { round_number: 2, is_wsa: false },
      { round_number: 3, is_wsa: false },
    ]);
    const custom = (
      await org.client.rpc("add_category", {
        p_tournament: t,
        p_name: "Long range",
        p_copy_from: men,
      })
    ).data as string;
    expect(
      (
        await admin.from("rounds").select("is_wsa").eq("category_id", custom)
      ).data!.every((r) => r.is_wsa === false),
    ).toBe(true);
    // Copying a shorter category over a longer one removes the extra rounds.
    const short = (
      await org.client.rpc("add_category", { p_tournament: t, p_kind: "women" })
    ).data as string;
    await org.client.rpc("copy_category_rules", { p_from: short, p_to: men });
    expect(
      (await admin.from("rounds").select("round_number").eq("category_id", men))
        .data,
    ).toHaveLength(1);
  });

  it("refuses other organisers, other tournaments and a locked tournament", async () => {
    const { t, men } = await setupMen(org);
    const women = (
      await org.client.rpc("add_category", { p_tournament: t, p_kind: "women" })
    ).data as string;
    expect(
      failure(
        await other.client.rpc("copy_category_rules", {
          p_from: men,
          p_to: women,
        }),
      ),
    ).toBeTruthy();
    expect(
      failure(
        await other.client.rpc("add_category", {
          p_tournament: t,
          p_name: "X",
          p_copy_from: men,
        }),
      ),
    ).toBeTruthy();

    const { men: elsewhere } = await setupMen(org);
    expect(
      failure(
        await org.client.rpc("copy_category_rules", {
          p_from: elsewhere,
          p_to: women,
        }),
      ),
    ).toMatch(/copy_other_tournament/);

    await advance(t, "live");
    expect(
      failure(
        await org.client.rpc("copy_category_rules", {
          p_from: men,
          p_to: women,
        }),
      ),
    ).toBeTruthy();
    // An admin may still change rules of a live tournament.
    expect(
      (
        await boss.client.rpc("copy_category_rules", {
          p_from: men,
          p_to: women,
        })
      ).error,
    ).toBeNull();
  });
});
