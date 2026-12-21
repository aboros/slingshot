import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service } from "./helpers";

const baseURL = "http://localhost:3000";

test("a finished tournament has results, WSA, diplomas and public shooter pages (not for children)", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await createUser("e2e-pub-org", { organiser: true });
  const { id, names, entries } = await seedLiveTournament(owner.id, [], 2);

  // Round 1 is a WSA round; both shoot both rounds, Alpha better than Bravo.
  const wsa = await service
    .from("rounds")
    .update({ is_wsa: true })
    .eq("round_number", 1)
    .in(
      "category_id",
      (
        await service.from("categories").select("id").eq("tournament_id", id)
      ).data!.map((c) => c.id),
    );
  if (wsa.error) throw wsa.error;
  const rows = [
    ...[1, 2, 3].map((p) => ({ e: 0, r: 1, p, hit: true })),
    ...[1, 2, 3].map((p) => ({ e: 0, r: 2, p, hit: true })),
    ...[1, 2, 3].map((p) => ({ e: 1, r: 1, p, hit: p === 1 })),
    ...[1, 2, 3].map((p) => ({ e: 1, r: 2, p, hit: false })),
  ].map((x) => ({
    tournament_id: id,
    entry_id: entries[x.e],
    round_number: x.r,
    position: x.p,
    hit: x.hit,
  }));
  const ins = await service.from("shots").insert(rows);
  if (ins.error) throw ins.error;
  const players = await service
    .from("entries")
    .select("id, player_id")
    .in("id", entries);
  const playerOf = (entryId: string) =>
    players.data!.find((p) => p.id === entryId)!.player_id;
  // Bravo is a child: no shooter page, no link.
  await service
    .from("players")
    .update({ is_child: true })
    .eq("id", playerOf(entries[1]));
  const fin = await service
    .from("tournaments")
    .update({ status: "finished" })
    .eq("id", id);
  if (fin.error) throw fin.error;

  const page = await (await browser.newContext({ baseURL })).newPage();

  // Tournament page: final results, adult linked, child not.
  await page.goto(`/en/tournaments/${id}`);
  const results = page.locator("section", { hasText: "Podium · Men" });
  await expect(results.getByRole("link", { name: names[0] })).toBeVisible();
  await expect(results.getByText(names[1])).toBeVisible();
  await expect(results.getByRole("link", { name: names[1] })).toHaveCount(0);

  // WSA: Alpha 3/3 = 100%, Bravo 1/3 = 33.3%; breakdown opens.
  await page.goto("/en/wsa?from=&to=");
  const alpha = page.locator("li", { hasText: names[0] });
  await expect(alpha.getByText("100%", { exact: true })).toBeVisible();
  await alpha.getByText("Per tournament").click();
  await expect(alpha.getByText("3/3")).toBeVisible();
  await expect(
    page
      .locator("li", { hasText: names[1] })
      .getByText("33.3%", { exact: true }),
  ).toBeVisible();

  // Print pages.
  await page.goto(`/en/tournaments/${id}/print/diplomas`);
  await expect(page.locator("[data-diploma]")).toHaveCount(2);
  await expect(page.locator("[data-diploma]").first()).toContainText(names[0]);
  await page.goto(`/en/tournaments/${id}/print/results`);
  await expect(page.getByRole("heading", { name: "Men" })).toBeVisible();
  await expect(page.getByText(names[0])).toBeVisible();
  await page.goto(`/en/tournaments/${id}/print/shots`);
  await expect(page.getByText("Round 1").first()).toBeVisible();

  // Shooter pages: adult yes (with history), child 404.
  await page.goto(`/en/players/${playerOf(entries[0])}`);
  await expect(page.getByRole("heading", { name: names[0] })).toBeVisible();
  await expect(page.getByText(/1\. of 2/)).toBeVisible();
  const child = await page.goto(`/en/players/${playerOf(entries[1])}`);
  expect(child?.status()).toBe(404);
  await expect(page.getByText("Page not found")).toBeVisible();
});

test("the tournament list shows live first and filters by status", async ({
  browser,
}) => {
  const owner = await createUser("e2e-pub-list", { organiser: true });
  const { id } = await seedLiveTournament(owner.id, []);
  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto("/en/tournaments");
  await expect(page.getByText("Live", { exact: true }).first()).toBeVisible();
  // A Live card opens the leaderboard.
  await expect(
    page.locator(`a[href$="/tournaments/${id}/leaderboard"]`),
  ).toBeVisible();
  // The status filter keeps only matching tournaments.
  await page.goto("/en/tournaments?status=finished");
  await expect(page.locator(`a[href$="/tournaments/${id}"]`)).toHaveCount(0);
});
