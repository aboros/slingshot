import { expect, test } from "@playwright/test";
import {
  addWomenCategory,
  createUser,
  seedLiveTournament,
  service,
} from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { viewport: { width: 390, height: 844 }, baseURL };

test("home shows the live tournament and a tournament page links to its leaderboard", async ({
  browser,
}) => {
  const owner = await createUser("e2e-ui-home", { organiser: true });
  const { id } = await seedLiveTournament(owner.id, [], 2);
  const page = await (await browser.newContext(mobile)).newPage();

  await page.goto("/en");
  await expect(page.getByText("LIVE NOW")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.goto(`/en/tournaments/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Score Cup",
  );
  await page.getByRole("link", { name: "Open live leaderboard" }).click();
  await expect(page).toHaveURL(new RegExp(`/tournaments/${id}/leaderboard`));
});

test("leaderboard on a phone: category chips, filter sheet and big enough touch targets", async ({
  browser,
}) => {
  const owner = await createUser("e2e-ui-lb", { organiser: true });
  const { id } = await seedLiveTournament(owner.id, [], 2);
  await addWomenCategory(id);
  const page = await (await browser.newContext(mobile)).newPage();
  await page.goto(`/en/tournaments/${id}/leaderboard`);

  for (const chip of [
    page.getByRole("button", { name: "Men", exact: true }),
    page.getByRole("button", { name: "Filters" }),
  ]) {
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  // The page does not scroll sideways at 390px.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  // The filter sheet is a modal dialog with the existing controls.
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await expect(sheet).toBeVisible();
  // The visible box is a styled label; tapping the text toggles the checkbox.
  await sheet.getByText("WSA rounds only").click();
  await expect(page).toHaveURL(/wsa=1/);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
});

test("the tournament list chips keep the filter in the URL", async ({
  browser,
}) => {
  const page = await (await browser.newContext(mobile)).newPage();
  await page.goto("/en/tournaments");
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/status=open/);
  await expect(
    page.getByRole("link", { name: "Open", exact: true }),
  ).toHaveAttribute("aria-current", "true");
});

test("leaderboard chip follows the tournament status: Live while live, Finished once finished", async ({
  browser,
}) => {
  const owner = await createUser("e2e-ui-chip", { organiser: true });
  const { id } = await seedLiveTournament(owner.id, [], 1);
  const page = await (await browser.newContext(mobile)).newPage();
  const chip = page
    .getByRole("status")
    .filter({ hasText: /^(Live|Finished)$/ });

  await page.goto(`/en/tournaments/${id}/leaderboard`);
  await expect(chip).toHaveText("Live");

  const { error } = await service
    .from("tournaments")
    .update({ status: "finished" })
    .eq("id", id);
  expect(error).toBeNull();
  await page.goto(`/en/tournaments/${id}/leaderboard`);
  await expect(chip).toHaveText("Finished");
});
