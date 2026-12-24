import { test, expect } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { baseURL, viewport: { width: 390, height: 844 } };

test("assign scorers by name or email, and remove them", async ({
  browser,
}) => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const org = await createUser("e2e-scorer-org", { organiser: true });
  // One person with a player record (found by name), one without (email only).
  const named = await createUser("e2e-scorer-named");
  const name = `Zsófia Scorer ${suffix}`;
  await service
    .from("players")
    .insert({ display_name: name, user_id: named.id });
  const unnamed = await createUser("e2e-scorer-unnamed");
  const ownName = `Olga Owner ${suffix}`;
  await service
    .from("players")
    .insert({ display_name: ownName, user_id: org.id });
  const { data: t } = await service
    .from("tournaments")
    .insert({
      name: `Scorer Cup ${suffix}`,
      event_date: "2026-12-20",
      owner_id: org.id,
    })
    .select("id")
    .single();

  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${t!.id}/scorers`);
  await page.getByRole("link", { name: "Add scorer" }).click();
  await expect(page).toHaveURL(/add=scorer$/);

  // By name: any word order, no accents; Enter assigns.
  const search = page.getByRole("combobox", { name: "Search people by name" });
  await search.fill(`${suffix} zsofia`);
  const result = page.getByRole("option", { name: new RegExp(suffix) });
  await expect(result).toBeVisible();
  await search.press("Enter");
  await expect(page.getByText("Scorer assigned.")).toBeVisible();
  await expect(result).toContainText("Assigned");

  // The owner can assign themselves too (issue #67).
  await search.fill(ownName);
  const own = page.getByRole("option", { name: ownName });
  await own.getByRole("button", { name: "Add" }).click();
  await expect(own).toContainText("Assigned");

  // By email, when the search finds nobody.
  await search.fill(unnamed.email);
  await expect(page.getByText("Nobody found.")).toBeVisible();
  await expect(page.getByLabel("User email")).toHaveValue(unnamed.email);
  await page.getByRole("button", { name: "Assign scorer" }).click();
  await expect(search).toHaveValue("");

  // Back closes the sheet; the list is up to date, also after a reload.
  await page.goBack();
  await expect(page).toHaveURL(/scorers$/);
  const rows = page.getByRole("listitem").filter({
    has: page.getByRole("button", { name: "Remove" }),
  });
  await expect(rows).toHaveCount(3);
  await page.reload();
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: name })).toBeVisible();

  await rows
    .filter({ hasText: name })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText("Scorer removed.")).toBeVisible();
  await expect(rows).toHaveCount(2);
  const { data: left } = await service
    .from("tournament_scorers")
    .select("user_id")
    .eq("tournament_id", t!.id);
  expect(left!.map((s) => s.user_id).sort()).toEqual(
    [org.id, unnamed.id].sort(),
  );

  // A deep link opens the sheet; an unknown address says so.
  await page.goto(`/en/organiser/${t!.id}/scorers?add=scorer`);
  await search.fill(`nobody-${suffix}@example.test`);
  await page.getByRole("button", { name: "Assign scorer" }).click();
  await expect(
    page.getByText("No user with that email address."),
  ).toBeVisible();
});
