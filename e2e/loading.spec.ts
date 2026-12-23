import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service } from "./helpers";

const baseURL = "http://localhost:3000";
const unknown = "00000000-0000-4000-8000-000000000000";

// Public routes got `loading.tsx`. That must not turn a missing page into a
// streamed 200: the `[id]/layout.tsx` existence checks run before the boundary.
test("unknown ids are real 404s on every public [id] route", async ({
  browser,
}) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  for (const id of [unknown, "not-a-uuid"]) {
    for (const path of [
      `/en/tournaments/${id}`,
      `/en/tournaments/${id}/leaderboard`,
      `/en/tournaments/${id}/statistics`,
      `/en/tournaments/${id}/print/results`,
      `/en/tournaments/${id}/print/diplomas`,
      `/en/tournaments/${id}/print/shots`,
      `/en/players/${id}`,
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
  }
});

test("draft tournaments are 404 on the detail, leaderboard and print routes", async ({
  browser,
}) => {
  const owner = await createUser("e2e-load-draft", { organiser: true });
  const { data: t } = await service
    .from("tournaments")
    .insert({ name: "Hidden", event_date: "2026-12-20", owner_id: owner.id })
    .select("id")
    .single();
  const page = await (await browser.newContext({ baseURL })).newPage();
  for (const path of [
    `/en/tournaments/${t!.id}`,
    `/en/tournaments/${t!.id}/leaderboard`,
    `/en/tournaments/${t!.id}/statistics`,
    `/en/tournaments/${t!.id}/print/results`,
  ]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});

test("a live tournament still renders (200) and a slow navigation shows the progress bar", async ({
  browser,
}) => {
  const owner = await createUser("e2e-load-live", { organiser: true });
  const { id } = await seedLiveTournament(owner.id, []);
  const page = await (await browser.newContext({ baseURL })).newPage();
  expect((await page.goto(`/en/tournaments/${id}`))?.status()).toBe(200);

  await page.goto("/en/tournaments");
  // Hold the page data of the next navigation (not the prefetched shell).
  await page.route(
    (url) =>
      url.pathname === `/en/tournaments/${id}/leaderboard` && url.search !== "",
    async (route) => {
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    },
  );
  await page
    .locator(`a[href="/en/tournaments/${id}/leaderboard"]`)
    .first()
    .click();
  // Not prefetched: the old page stays while the request runs, so the bar
  // under the header gives the feedback.
  await expect(page.getByRole("progressbar", { name: "Loading…" })).toBeVisible(
    { timeout: 1500 },
  );
  await expect(page).toHaveURL(new RegExp(`/tournaments/${id}/leaderboard$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
    timeout: 10_000,
  });
});
