import { expect, test } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";

async function seedLiveTournament(ownerId: string, scorerIds: string[]) {
  const suffix = crypto.randomUUID().slice(0, 8);
  const { data: t, error } = await service
    .from("tournaments")
    .insert({
      name: `Score Cup ${suffix}`,
      event_date: "2026-12-20",
      owner_id: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  const { data: cat } = await service
    .from("categories")
    .insert({ tournament_id: t.id, kind: "men" })
    .select("id")
    .single();
  await service.from("rounds").insert({
    category_id: cat!.id,
    round_number: 1,
    target_line: [8, 7, 6],
    multiplier: 1,
  });
  await service.from("category_points").insert(
    [3, 4, 5, 6, 7, 8].map((target_type, i) => ({
      category_id: cat!.id,
      target_type,
      points: [15, 10, 8, 6, 4, 2][i],
    })),
  );
  const names = [`Alpha ${suffix}`, `Bravo ${suffix}`];
  const entries: string[] = [];
  for (const n of names) {
    const { data: p } = await service
      .from("players")
      .insert({ display_name: n })
      .select("id")
      .single();
    const { data: e } = await service
      .from("entries")
      .insert({
        tournament_id: t.id,
        category_id: cat!.id,
        player_id: p!.id,
      })
      .select("id")
      .single();
    entries.push(e!.id);
  }
  await service
    .from("tournament_scorers")
    .insert(scorerIds.map((user_id) => ({ tournament_id: t.id, user_id })));
  for (const status of ["open", "live"]) {
    const { error: e } = await service
      .from("tournaments")
      .update({ status })
      .eq("id", t.id);
    if (e) throw e;
  }
  return { id: t.id, names, entries };
}

test("two devices score different shooters at once, a duplicate slot is rejected, and the organiser corrects", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const owner = await createUser("e2e-score-org", { organiser: true });
  const a = await createUser("e2e-score-a");
  const b = await createUser("e2e-score-b");
  const { id, names, entries } = await seedLiveTournament(owner.id, [
    a.id,
    b.id,
  ]);

  const pageA = await (await browser.newContext({ baseURL })).newPage();
  const pageB = await (await browser.newContext({ baseURL })).newPage();
  await signIn(pageA, a.email);
  await signIn(pageB, b.email);

  // --- Different shooters at the same time.
  await Promise.all(
    [pageA, pageB].map(async (page, i) => {
      await page.goto(`/en/score/${id}`);
      await page.getByRole("button", { name: names[i] }).click();
      await expect(page.getByText("Next target: 8 cm")).toBeVisible();
    }),
  );
  await Promise.all(
    [pageA, pageB].map((page) =>
      page.getByRole("button", { name: "Hit", exact: true }).click(),
    ),
  );
  await expect(pageA.getByText("Next target: 7 cm")).toBeVisible();
  await expect(pageB.getByText("Next target: 7 cm")).toBeVisible();
  const { data: stored } = await service
    .from("shots")
    .select("entry_id, scored_by")
    .eq("tournament_id", id);
  expect(stored).toHaveLength(2);
  expect(new Set(stored!.map((s) => s.scored_by))).toEqual(
    new Set([a.id, b.id]),
  );

  // --- Same shooter on two devices: the second write hits an occupied slot.
  await pageB.goto(`/en/score/${id}`);
  await pageA.reload();
  // Both devices remembered their shooter; A shoots position 2, B is stale.
  await expect(pageB.getByText("Next target: 7 cm")).toBeVisible();
  await expect(pageA.getByText("Next target: 7 cm")).toBeVisible();
  await pageA.getByRole("button", { name: "Change shooter" }).click();
  await pageA.getByRole("button", { name: names[1] }).click();
  await expect(pageA.getByText("Next target: 7 cm")).toBeVisible();
  await pageA.getByRole("button", { name: "Hit", exact: true }).click();
  await expect(pageA.getByText("Next target: 6 cm")).toBeVisible();
  await pageB.getByRole("button", { name: "Miss", exact: true }).click();
  await expect(
    pageB.getByRole("alert").filter({ hasText: "already recorded" }),
  ).toBeVisible();
  const { data: slot } = await service
    .from("shots")
    .select("id, hit")
    .eq("entry_id", entries[1])
    .eq("position", 2)
    .is("voided_at", null);
  expect(slot).toEqual([expect.objectContaining({ hit: true })]);

  // --- Undo the latest shot.
  await pageA.getByRole("button", { name: "Undo" }).click();
  await expect(pageA.getByText("Next target: 7 cm")).toBeVisible();

  // --- The organiser corrects a shot; it shows up in the audit log.
  const orgPage = await (await browser.newContext({ baseURL })).newPage();
  await signIn(orgPage, owner.email);
  await orgPage.goto(`/en/organiser/${id}/shots?entry=${entries[0]}`);
  await orgPage.getByRole("button", { name: "Change to miss" }).click();
  await expect(orgPage.getByText("Shot corrected.")).toBeVisible();
  await orgPage.goto(`/en/organiser/${id}/audit`);
  await expect(orgPage.getByText("INSERT shots").first()).toBeVisible();
  await expect(orgPage.getByText("voided").first()).toBeVisible();
});

test("a shooter's round can be forfeited and undone", async ({ browser }) => {
  test.setTimeout(60_000);
  const owner = await createUser("e2e-forfeit-org", { organiser: true });
  const sc = await createUser("e2e-forfeit-scorer");
  const { id, names } = await seedLiveTournament(owner.id, [sc.id]);
  const page = await (await browser.newContext({ baseURL })).newPage();
  await signIn(page, sc.email);
  await page.goto(`/en/score/${id}`);
  await page.getByRole("button", { name: names[0] }).click();
  await page.getByRole("button", { name: "Skip round" }).click();
  await page.getByRole("button", { name: "Confirm: skip round" }).click();
  await expect(page.getByText("This round is forfeited.")).toBeVisible();
  await page.getByRole("button", { name: "Undo forfeit" }).click();
  await expect(page.getByText("Next target: 8 cm")).toBeVisible();
});

test("tied shooters can shoot off until the tie is resolved", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const owner = await createUser("e2e-so-org", { organiser: true });
  const sc = await createUser("e2e-so-scorer");
  const { id, names, entries } = await seedLiveTournament(owner.id, [sc.id]);
  for (const entry_id of entries) {
    const { error } = await service.from("shots").insert(
      [1, 2, 3].map((position) => ({
        tournament_id: id,
        entry_id,
        round_number: 1,
        position,
        hit: true,
      })),
    );
    if (error) throw error;
  }
  const page = await (await browser.newContext({ baseURL })).newPage();
  await signIn(page, sc.email);
  await page.goto(`/en/score/${id}/shootoff`);
  await expect(page.getByText(`tied on 12 points`)).toBeVisible();
  await page.getByRole("button", { name: "Start shoot-off" }).click();
  await expect(page.getByText("Shoot-off round 1")).toBeVisible();
  // First shooter hits all three, second misses all three.
  const first = page.locator("div.rounded.border", { hasText: names[0] });
  const second = page.locator("div.rounded.border", { hasText: names[1] });
  for (let i = 0; i < 3; i++) {
    await first.getByRole("button", { name: /^Hit/ }).click();
    await expect(first.getByText("✓")).toBeVisible();
    await second.getByRole("button", { name: "Miss" }).click();
  }
  await expect(page.getByText("No ties to resolve right now.")).toBeVisible();
});
