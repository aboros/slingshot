import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service } from "./helpers";

const baseURL = "http://localhost:3000";

const shots = (
  tournamentId: string,
  entryId: string,
  round: number,
  hits: boolean[],
) =>
  hits.map((hit, i) => ({
    tournament_id: tournamentId,
    entry_id: entryId,
    round_number: round,
    position: i + 1,
    hit,
  }));

test("an anonymous observer sees new shots live, and the filters live in the URL", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await createUser("e2e-lb-org", { organiser: true });
  const { id, names, entries } = await seedLiveTournament(owner.id, [], 2);
  const { data: pl } = await service
    .from("entries")
    .select("player_id")
    .eq("id", entries[0])
    .single();
  await service
    .from("players")
    .update({ country: "HU" })
    .eq("id", pl!.player_id);

  const observer = await (await browser.newContext({ baseURL })).newPage();
  const row = (name: string) => observer.locator("tr", { hasText: name });
  await observer.goto(`/en/tournaments/${id}/leaderboard`);
  await expect(row(names[0])).toBeVisible();
  await expect(
    row(names[0]).getByRole("img", { name: "Hungary" }),
  ).toBeVisible();
  await expect(row(names[0]).getByText("–").first()).toBeVisible();
  // Let the subscription start streaming before writing.
  await observer.waitForTimeout(3500);

  // A shot recorded elsewhere appears without reloading.
  const { error } = await service
    .from("shots")
    .insert(shots(id, entries[0], 1, [true, true, true]));
  if (error) throw error;
  await expect(row(names[0]).getByText("12")).toBeVisible({ timeout: 10_000 });
  await expect(row(names[0]).getByText("1/2")).toBeVisible();

  // The second shooter has an unfinished round 1.
  await service.from("shots").insert(shots(id, entries[1], 1, [true, false]));
  await expect(
    row(names[1]).getByRole("cell", { name: "1/2", exact: true }),
  ).toBeVisible({ timeout: 10_000 });

  // "After round 1" lists only entries that finished it.
  await observer.goto(`/en/tournaments/${id}/leaderboard?mode=after&round=1`);
  await expect(row(names[0])).toBeVisible();
  await expect(row(names[1])).toHaveCount(0);

  // Controls write the URL, and it survives a reload.
  await observer.goto(`/en/tournaments/${id}/leaderboard`);
  await observer.getByRole("button", { name: "After round" }).click();
  await expect(observer).toHaveURL(/mode=after&round=1/);
  await observer.getByLabel("Minimum rounds finished").selectOption("1");
  await expect(observer).toHaveURL(/minRounds=1/);
  await observer.reload();
  await expect(observer).toHaveURL(/mode=after&round=1&minRounds=1/);
  await expect(row(names[1])).toHaveCount(0);

  // Display mode hides the controls.
  await observer.getByRole("button", { name: "Display mode" }).click();
  await expect(observer).toHaveURL(/display=1/);
  await expect(observer.getByRole("button", { name: "Live" })).toHaveCount(0);
});

test("a draft tournament has no public leaderboard", async ({ browser }) => {
  const owner = await createUser("e2e-lb-draft", { organiser: true });
  const { data: t } = await service
    .from("tournaments")
    .insert({ name: "Hidden", event_date: "2026-12-20", owner_id: owner.id })
    .select("id")
    .single();
  const page = await (await browser.newContext({ baseURL })).newPage();
  const res = await page.goto(`/en/tournaments/${t!.id}/leaderboard`);
  expect(res?.status()).toBe(404);
});
