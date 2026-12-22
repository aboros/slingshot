import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";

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

  // --- Finish needs the confirmation, shows progress, then results are final.
  await orgPage.goto(`/en/organiser/${id}`);
  await expect(
    orgPage.getByText(/shooters have finished every round/),
  ).toBeVisible();
  await orgPage.getByRole("button", { name: "Finish tournament" }).click(); // blocked by the required checkbox
  await expect(
    orgPage.getByText("The tournament is finished.", { exact: true }),
  ).toHaveCount(0);
  await orgPage
    .locator("label", { hasText: /I understand that finishing stops scoring/ })
    .click();
  await orgPage.getByRole("button", { name: "Finish tournament" }).click();
  await expect(
    orgPage.getByText("The tournament is finished.", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    orgPage.getByRole("link", { name: "View results" }),
  ).toBeVisible();
});

test("the shooter list follows rounds scored on another device", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const owner = await createUser("e2e-list-org", { organiser: true });
  const sc = await createUser("e2e-list-scorer");
  const { id, names, entries } = await seedLiveTournament(owner.id, [sc.id]);
  const page = await (await browser.newContext({ baseURL })).newPage();
  await signIn(page, sc.email);
  await page.goto(`/en/score/${id}`);
  const todo = page.getByRole("button", { name: /^To shoot/ });
  const done = page.getByRole("button", { name: /^Done ·/ });
  await expect(todo).toHaveText("To shoot · 2");

  // Written elsewhere: one shooter finishes, the other has a forfeit.
  const { data: shots, error } = await service
    .from("shots")
    .insert(
      [1, 2, 3].map((position) => ({
        tournament_id: id,
        entry_id: entries[0],
        round_number: 1,
        position,
        hit: true,
      })),
    )
    .select("id");
  if (error) throw error;
  await expect(done).toHaveText("Done · 1", { timeout: 10_000 });
  await done.click();
  await expect(
    page.getByRole("button", { name: new RegExp(`${names[0]}.*Done`) }),
  ).toBeVisible();

  const { error: forfeitError } = await service
    .from("forfeits")
    .insert({ tournament_id: id, entry_id: entries[1], round_number: 1 });
  if (forfeitError) throw forfeitError;
  await expect(done).toHaveText("Done · 2", { timeout: 10_000 });

  // An undo elsewhere takes the mark away again.
  const { error: voidError } = await service
    .from("shots")
    .update({ voided_at: new Date().toISOString() })
    .eq("id", shots[0].id);
  if (voidError) throw voidError;
  await expect(done).toHaveText("Done · 1", { timeout: 10_000 });
  await expect(todo).toHaveText("To shoot · 1");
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
  const card = (name: string) =>
    page
      .locator("section div")
      .filter({ has: page.getByText(name, { exact: false }) })
      .filter({ has: page.getByRole("button", { name: "Miss" }) })
      .last();
  const first = card(names[0]);
  const second = card(names[1]);
  for (let i = 0; i < 3; i++) {
    await first.getByRole("button", { name: /^Hit/ }).click();
    await expect(first.getByText("✓")).toBeVisible();
    await second.getByRole("button", { name: "Miss" }).click();
  }
  await expect(page.getByText("No ties to resolve right now.")).toBeVisible();
});

test("scoring on a phone: round finished screen, Done list, big targets, name search", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await createUser("e2e-phone-org", { organiser: true });
  const sc = await createUser("e2e-phone-scorer");
  const { id, names } = await seedLiveTournament(owner.id, [sc.id], 2);
  const page = await (
    await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
    })
  ).newPage();
  await signIn(page, sc.email);

  // The index shows progress.
  await page.goto("/en/score");
  await expect(page.getByText("2 shooters · 0 finished")).toBeVisible();

  // Search ignores case and word order.
  await page.goto(`/en/score/${id}`);
  await page
    .getByRole("searchbox")
    .fill(names[1].toLowerCase().split(" ").reverse().join(" "));
  await expect(page.getByRole("button", { name: names[0] })).toHaveCount(0);
  await page.getByRole("searchbox").fill("");

  await page.getByRole("button", { name: names[0] }).click();
  const hit = page.getByRole("button", { name: "Hit", exact: true });
  const miss = page.getByRole("button", { name: "Miss", exact: true });
  // Hit and Miss are at least 88px; the other controls at least 48px.
  for (const b of [hit, miss]) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(88);
  }
  for (const name of ["Undo", "Skip round", "Change shooter"]) {
    expect(
      (await page.getByRole("button", { name }).boundingBox())!.height,
    ).toBeGreaterThanOrEqual(48);
  }

  // Result is shown in words as well as colour: hit, miss, next.
  await hit.click();
  await expect(page.getByText("Next target: 7 cm")).toBeVisible();
  await miss.click();
  await hit.click();
  await expect(page.getByText("Round 1 finished")).toBeVisible();
  await expect(
    page.getByText("8 points in total · 1 of 2 rounds"),
  ).toBeVisible();

  // Next round continues with the same shooter.
  await page.getByRole("button", { name: "Next round (R2)" }).click();
  await expect(page.getByText("Next target: 5 cm")).toBeVisible();

  // Back at the list, the shooter is still to shoot (1 of 2 rounds).
  await page.getByRole("button", { name: "Change shooter" }).click();
  await expect(page.getByText("1/2")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Done · 0/ })).toBeVisible();

  // No sideways scrolling.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
  ).toBe(false);
});

test("while a shot is being written the pressed button is busy and nothing looks recorded yet", async ({
  browser,
}) => {
  const owner = await createUser("e2e-score-pend-org", { organiser: true });
  const a = await createUser("e2e-score-pend");
  const { id, names } = await seedLiveTournament(owner.id, [a.id]);
  const page = await (await browser.newContext({ baseURL })).newPage();
  await signIn(page, a.email);
  await page.goto(`/en/score/${id}`);
  await page.getByRole("button", { name: names[0] }).click();
  await expect(page.getByText("Next target: 8 cm")).toBeVisible();

  // Hold the insert: the board must not move on (no optimistic update).
  await page.route("**/rest/v1/shots*", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const hit = page.getByRole("button", { name: "Hit", exact: true });
  await hit.click();
  await expect(hit).toHaveAttribute("aria-busy", "true");
  await expect(
    page.getByRole("status").filter({ hasText: "Saving shot" }),
  ).toHaveCount(1);
  await expect(page.getByText("Next target: 8 cm")).toBeVisible();
  await expect(page.getByText("Next target: 7 cm")).toBeVisible({
    timeout: 10_000,
  });
  await expect(hit).not.toHaveAttribute("aria-busy", "true");
});
