import { expect, test } from "@playwright/test";
import {
  addWomenCategory,
  createUser,
  seedLiveTournament,
  service,
} from "./helpers";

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
  const row = (name: string) =>
    observer.locator("[data-entry]", { hasText: name });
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
  await expect(row(names[0]).getByText("1 of 2 rounds")).toBeVisible();

  // The second shooter has an unfinished round 1.
  await service.from("shots").insert(shots(id, entries[1], 1, [true, false]));
  // Tap to expand: the details row shows hits/shots (1 hit of 2 shots).
  await row(names[1]).locator("summary").click();
  await expect(row(names[1]).getByText("1/2", { exact: true })).toBeVisible({
    timeout: 10_000,
  });

  // "After round 1" lists only entries that finished it.
  await observer.goto(`/en/tournaments/${id}/leaderboard?mode=after&round=1`);
  await expect(row(names[0])).toBeVisible();
  await expect(row(names[1])).toHaveCount(0);

  // Controls write the URL, and it survives a reload.
  await observer.goto(`/en/tournaments/${id}/leaderboard`);
  await observer.getByRole("button", { name: "Filters" }).click();
  await observer.getByRole("button", { name: "After round" }).click();
  await expect(observer).toHaveURL(/mode=after&round=1/);
  await observer.getByLabel("Minimum rounds finished").selectOption("1");
  await expect(observer).toHaveURL(/minRounds=1/);
  await observer.reload();
  await expect(observer).toHaveURL(/mode=after&round=1&minRounds=1/);
  await expect(row(names[1])).toHaveCount(0);

  // Display mode hides the controls.
  await observer.getByRole("button", { name: "Filters" }).click();
  await observer.getByRole("button", { name: "Display mode" }).click();
  await expect(observer).toHaveURL(/display=1/);
  await expect(
    observer.getByRole("button", { name: "Exit display mode" }),
  ).toBeVisible();
  await expect(observer.getByRole("button", { name: "Filters" })).toHaveCount(
    0,
  );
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

const setStatus = async (id: string, status: string) => {
  const { error } = await service
    .from("tournaments")
    .update({ status })
    .eq("id", id);
  if (error) throw error;
};

test("tabs and filters of a finished tournament change without any request", async ({
  browser,
}) => {
  const owner = await createUser("e2e-lb-tabs", { organiser: true });
  const { id, entries } = await seedLiveTournament(owner.id, []);
  const women = await addWomenCategory(id);
  await service.from("shots").insert(shots(id, entries[0], 1, [true, true]));
  await setStatus(id, "finished");

  const page = await (await browser.newContext({ baseURL })).newPage();
  const sockets: string[] = [];
  page.on("websocket", (ws) => {
    if (ws.url().includes("/realtime/")) sockets.push(ws.url());
  });
  await page.goto(`/en/tournaments/${id}/leaderboard`);
  const tabs = page.getByRole("group", { name: "Leaderboard view" });
  const tab = (name: string) => tabs.getByRole("button", { name, exact: true });
  const rows = page.locator("[data-entry]");
  await expect(tab("Combined")).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: women.name })).toContainText("Women");
  await page.waitForLoadState("networkidle");

  const requests: string[] = [];
  page.on("request", (r) => {
    // Flag images are static files, loaded when a flag first shows.
    if (!r.url().includes("/_next/static/")) requests.push(r.url());
  });

  await tab("By category").click();
  await expect(page).toHaveURL(/view=categories/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Men",
    "Women",
  ]);
  await tab("Women").click();
  await expect(tab("Women")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`cat=${women.categoryId}`));
  await expect(rows).toHaveCount(1);
  await tab("Combined").click();
  await expect(rows).toHaveCount(3);

  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByText("Women").click();
  await expect(rows).toHaveCount(2);
  await sheet.getByRole("button", { name: "Display mode" }).click();
  await expect(
    page.getByRole("button", { name: "Exit display mode" }),
  ).toBeVisible();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Exit display mode" }).click();

  expect(requests).toEqual([]);
  expect(sockets).toEqual([]);

  // Links from before the tabs, and the tab surviving a reload.
  await page.goto(`/en/tournaments/${id}/leaderboard?cats=${women.categoryId}`);
  await expect(tab("Women")).toHaveAttribute("aria-pressed", "true");
  await page.goto(`/en/tournaments/${id}/leaderboard?view=combined`);
  await expect(tab("Combined")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Back to the tournament" }).click();
  await expect(page).toHaveURL(new RegExp(`/tournaments/${id}$`));
});

test("an open leaderboard starts by itself and stops when the tournament finishes", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await createUser("e2e-lb-status", { organiser: true });
  const { id, names, entries } = await seedLiveTournament(owner.id, []);
  await setStatus(id, "open");

  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto(`/en/tournaments/${id}/leaderboard?display=1`);
  const badge = page.getByRole("status").filter({
    hasText: /^(Open|Live|Finished)$/,
  });
  await expect(badge).toHaveText("Open");
  // The 30 s check also runs when the page becomes visible again.
  const recheck = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await setStatus(id, "live");
  await recheck();
  await expect(badge).toHaveText("Live");
  await page.waitForTimeout(3500);
  const row = page.locator("[data-entry]", { hasText: names[0] });
  await service.from("shots").insert(shots(id, entries[0], 1, [true]));
  await expect(row).toContainText("2", { timeout: 10_000 });

  await setStatus(id, "finished");
  await recheck();
  await expect(badge).toHaveText("Finished");
  await expect(page).toHaveURL(/display=1/);
});
