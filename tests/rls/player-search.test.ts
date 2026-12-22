import { describe, expect, it } from "vitest";
import { SEARCH_CASES } from "../../src/lib/name-search.cases";
import { anonClient, createPlayer, createUser, failure } from "./helpers";

/** A lowercase tag no other test data contains, so cases do not see each other. */
const tag = () =>
  `q${crypto
    .randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 8)}x`;

async function find(
  client: Awaited<ReturnType<typeof createUser>>["client"],
  query: string,
  extra: Record<string, unknown> = {},
) {
  const { data, error } = await client.rpc("search_players", {
    p_query: query,
    p_limit: 200,
    ...extra,
  });
  expect(error).toBeNull();
  return (data ?? []) as { id: string; display_name: string }[];
}

describe("search_players", () => {
  it("answers like the TypeScript matching for every shared case", async () => {
    const boss = await createUser("search-admin", { admin: true });
    const t = tag();
    // One player per distinct name; the tag keeps them apart from other data.
    const names = [...new Set(SEARCH_CASES.map((c) => c.name))];
    const ids = new Map<string, string>();
    for (const name of names) ids.set(name, await createPlayer(`${name} ${t}`));

    for (const c of SEARCH_CASES) {
      const rows = await find(boss.client, `${c.query} ${t}`);
      const hit = rows.some((r) => r.id === ids.get(c.name));
      expect(hit, `${JSON.stringify(c.query)} vs ${c.name}`).toBe(c.found);
    }
  });

  it("finds Csöngető Csaba by given name first, family name first and without accents", async () => {
    const boss = await createUser("search-admin", { admin: true });
    const t = tag();
    const id = await createPlayer(`Csöngető Csaba ${t}`);
    for (const q of ["Csaba Csöngető", "Csöngető Csaba", "csongeto"]) {
      const rows = await find(boss.client, `${q} ${t}`);
      expect(rows.map((r) => r.id)).toEqual([id]);
    }
  });

  it("treats punctuation and LIKE characters as separators, not patterns", async () => {
    const boss = await createUser("search-admin", { admin: true });
    const t = tag();
    const id = await createPlayer(`Percent Player ${t}`);
    await createPlayer(`Other Person ${t}`);
    for (const q of [`%${t}`, `_ _ ${t}`, `perc% pl_yer ${t}`])
      expect((await find(boss.client, q)).length).toBeGreaterThan(0);
    // "%" and "_" must not act as wildcards: no word is left to match "Other".
    expect((await find(boss.client, `P_rcent ${t}`)).map((r) => r.id)).toEqual([
      id,
    ]);
  });

  it("excludes a player, orders by name and pages", async () => {
    const boss = await createUser("search-admin", { admin: true });
    const t = tag();
    const a = await createPlayer(`Anna ${t}`);
    const b = await createPlayer(`Béla ${t}`);
    const c = await createPlayer(`Csaba ${t}`);
    expect((await find(boss.client, t)).map((r) => r.id)).toEqual([a, b, c]);
    expect(
      (await find(boss.client, t, { p_exclude: b })).map((r) => r.id),
    ).toEqual([a, c]);
    expect(
      (await find(boss.client, t, { p_limit: 1, p_offset: 1 })).map(
        (r) => r.id,
      ),
    ).toEqual([b]);
  });

  it("only returns what the caller may read (RLS)", async () => {
    const t = tag();
    const organiser = await createUser("search-org", { organiser: true });
    const id = await createPlayer(`Hidden Draft Guest ${t}`, {
      owner_id: organiser.id,
    });
    const shooter = await createUser("search-shooter");
    // A guest in no public tournament is invisible to a plain user ...
    expect(await find(shooter.client, t)).toHaveLength(0);
    // ... and visible to its owner (more: guest-ownership.test.ts).
    expect((await find(organiser.client, t)).map((r) => r.id)).toEqual([id]);
  });

  it("is not callable by anonymous visitors", async () => {
    const { error } = await anonClient().rpc("search_players", {
      p_query: "csaba",
    });
    expect(failure({ error })).toMatch(/permission denied/);
  });
});
