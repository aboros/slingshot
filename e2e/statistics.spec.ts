import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service } from "./helpers";

const baseURL = "http://localhost:3000";

test("an anonymous observer follows statistics live, with tab and view in the URL", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await createUser("e2e-stats-org", { organiser: true });
  const { id, names, entries } = await seedLiveTournament(owner.id, [], 2);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const record = async (entry: string, round: number, hits: boolean[]) => {
    const { error } = await service.from("shots").insert(
      hits.map((hit, i) => ({
        tournament_id: id,
        entry_id: entry,
        round_number: round,
        position: i + 1,
        hit,
      })),
    );
    if (error) throw error;
  };

  // The page itself never scrolls sideways; only the table and chart do.
  const fitsThePhone = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

  // Reached from the leaderboard; nothing is shot yet.
  await page.goto(`/en/tournaments/${id}/leaderboard`);
  await page.getByRole("link", { name: "Statistics" }).click();
  await expect(
    page.getByRole("heading", { name: "No shots yet" }),
  ).toBeVisible();
  // Let the subscription start streaming before writing.
  await page.waitForTimeout(3500);

  await record(entries[0], 1, [true, true, true]);
  const row = (name: string) => page.getByRole("row", { name });
  await expect(row(names[0]).locator('[data-best="field"]')).toContainText(
    "12",
    { timeout: 10_000 },
  );
  await expect(row(names[0]).getByText("Not shot yet")).toBeAttached();
  await fitsThePhone();

  await page.getByRole("button", { name: "Ranking progression" }).click();
  await expect(page).toHaveURL(/statistics\?tab=progression/);
  await expect(page.getByText("1 of 5 selected")).toBeHidden();
  const shooter = page.getByRole("button", { name: names[0] });
  await expect(shooter).toHaveAttribute("aria-pressed", "true");
  await shooter.click();
  await expect(shooter).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(page).toHaveURL(/tab=progression/);
  await expect(page.getByTestId("progression-chart")).toBeVisible();

  await fitsThePhone();

  // Also reached from the tournament page, in another language.
  await page.goto(`/hu/tournaments/${id}`);
  await page.getByRole("link", { name: "Statisztika" }).click();
  await expect(page.getByRole("button", { name: "Körönként" })).toBeVisible();
});
