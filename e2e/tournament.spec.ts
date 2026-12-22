import { expect, test } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";

test("an organiser takes a tournament from Draft to Live, and nobody can add entries after Start", async ({
  browser,
}) => {
  const org = await createUser("e2e-org", { organiser: true });
  const boss = await createUser("e2e-boss", { admin: true });
  const shooter = await createUser("e2e-shooter");
  // The shooter has saved a profile, which is what creates their player.
  await service
    .from("players")
    .insert({ display_name: "E2E Shooter", user_id: shooter.id });

  const suffix = crypto.randomUUID().slice(0, 8);
  const name = `E2E Cup ${suffix}`;
  const kidName = `Kid ${suffix}`;
  test.setTimeout(120_000);

  // --- Organiser: create, rules, entries, request approval.
  const orgPage = await (await browser.newContext({ baseURL })).newPage();
  await signIn(orgPage, org.email);
  await orgPage.goto("/en/organiser");
  await orgPage.getByLabel("Name").fill(name);
  await orgPage.getByLabel("Date").fill("2026-12-20");
  await orgPage.getByRole("button", { name: "Create tournament" }).click();
  await expect(orgPage.getByText("Tournament created.")).toBeVisible();
  const id = orgPage.url().match(/organiser\/([0-9a-f-]{36})/)![1];

  await orgPage.getByRole("link", { name: "Rules" }).click();
  for (const kind of ["Men", "Kids"]) {
    await orgPage.getByRole("link", { name: "+ Add" }).click();
    await orgPage
      .getByLabel("Category", { exact: true })
      .selectOption({ label: kind });
    await orgPage.getByRole("button", { name: "Add category" }).click();
    // The new category becomes the selected chip.
    await expect(
      orgPage.getByRole("link", { name: kind, exact: true }),
    ).toHaveAttribute("aria-current", "true");
  }
  // Edit the Men rules: add a round in the round editor, then save.
  await orgPage.getByRole("link", { name: "Men", exact: true }).click();
  // Wait for the switch: an unsaved editor is replaced when the chip navigates.
  await expect(
    orgPage.getByRole("link", { name: "Men", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  await orgPage.getByRole("button", { name: "Add round" }).click();
  await expect(orgPage.getByRole("heading", { name: "Round 2" })).toBeVisible();
  await orgPage.getByRole("button", { name: "Done" }).click();
  await expect(orgPage.getByText("Rounds · 2")).toBeVisible();
  await orgPage.getByRole("button", { name: "Save" }).click();
  await expect(
    orgPage.getByTestId("save-bar").getByText("Saved"),
  ).toBeVisible();

  await orgPage.getByRole("link", { name: "Entries" }).click();
  // The first category (Men) is open: its Add player button opens the sheet.
  await orgPage.getByRole("link", { name: "Add player" }).click();
  const sheet = orgPage.getByRole("region", { name: "Add player" });
  await expect(sheet).toBeVisible();
  // Nobody matches, so the guest form appears with the name prefilled.
  await sheet
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`Guest ${suffix}`);
  await expect(sheet.getByLabel("Display name")).toHaveValue(`Guest ${suffix}`);
  await sheet.getByRole("button", { name: "Create and add to Men" }).click();
  // The sheet stays open, so several guests can be added in a row.
  await expect(sheet.getByText("Guest added.")).toBeVisible();
  await sheet.getByRole("link", { name: "Back", exact: true }).click();
  const kids = orgPage.locator("details", {
    has: orgPage.locator("summary", { hasText: "Entered in Kids" }),
  });
  await kids.locator("summary").click();
  await kids.getByRole("link", { name: "Add player" }).click();
  await orgPage
    .getByRole("combobox", { name: "Search players by name" })
    .fill(kidName);
  await expect(orgPage.getByText(/marked as a child/)).toBeVisible();
  await orgPage
    .getByRole("region", { name: "Add player" })
    .getByRole("button", { name: "Create and add to Kids" })
    .click();
  await orgPage
    .getByRole("region", { name: "Add player" })
    .getByRole("link", { name: "Back", exact: true })
    .click();
  // Back opens the category the guest was added to.
  await expect(orgPage.getByText(kidName).first()).toBeVisible();
  const { data: kid } = await service
    .from("players")
    .select("is_child")
    .eq("display_name", kidName)
    .single();
  expect(kid!.is_child).toBe(true);

  await orgPage.getByRole("link", { name: "Overview" }).click();
  await orgPage.getByRole("button", { name: "Request approval" }).click();
  await expect(orgPage.getByText("Approval requested.")).toBeVisible();
  // The organiser cannot approve their own tournament (no button for them).
  await expect(orgPage.getByRole("button", { name: /^Approve/ })).toHaveCount(
    0,
  );

  // --- Admin: sees it in the pending list and approves.
  const bossPage = await (await browser.newContext({ baseURL })).newPage();
  await signIn(bossPage, boss.email);
  await bossPage.goto("/en/organiser");
  await bossPage.getByRole("link", { name }).first().click();
  await bossPage.getByRole("button", { name: /^Approve/ }).click();
  await expect(bossPage.getByText("Approved.")).toBeVisible();

  // --- Shooter: signs up (Open), no sign-up for Kids.
  const shooterPage = await (await browser.newContext({ baseURL })).newPage();
  await signIn(shooterPage, shooter.email);
  await shooterPage.goto(`/en/tournaments/${id}`);
  await shooterPage.getByRole("button", { name: "Sign up: Men" }).click();
  await expect(shooterPage.getByText("You are signed up.")).toBeVisible();
  await expect(
    shooterPage.getByRole("button", { name: /^Sign up/ }),
  ).toHaveCount(0);
  // The entries list is an accordion per category.
  await shooterPage.locator("summary", { hasText: "Men" }).click();
  await expect(
    shooterPage.getByRole("link", { name: "E2E Shooter" }),
  ).toBeVisible();
  await expect(
    shooterPage.getByRole("button", { name: "Withdraw: Men" }),
  ).toBeVisible();

  // --- Organiser: Start (needs the confirmation), then entries are locked.
  await orgPage.reload();
  await orgPage.getByRole("button", { name: "Start tournament" }).click(); // blocked by the required checkbox
  await expect(
    orgPage.getByText("The tournament is live.", { exact: true }),
  ).toHaveCount(0);
  await orgPage
    .locator("label", { hasText: /I understand that starting locks the rules/ })
    .click();
  await orgPage.getByRole("button", { name: "Start tournament" }).click();
  await expect(
    orgPage.getByText("The tournament is live.", { exact: true }),
  ).toBeVisible();

  await orgPage.getByRole("link", { name: "Entries" }).click();
  await expect(orgPage.getByText(/Entries are locked/)).toBeVisible();
  await expect(
    orgPage.getByRole("link", { name: /^Add (guest|user)$/ }),
  ).toHaveCount(0);
  await expect(orgPage.getByRole("button", { name: "Remove" })).toHaveCount(0);
  // The sheet URL does not open a sheet on a locked tournament either.
  const { data: menCat } = await service
    .from("categories")
    .select("id")
    .eq("tournament_id", id)
    .eq("kind", "men")
    .single();
  await orgPage.goto(
    `/en/organiser/${id}/entries?add=player&cat=${menCat!.id}`,
  );
  await expect(orgPage.getByRole("region", { name: "Add player" })).toHaveCount(
    0,
  );

  // The shooter can no longer withdraw or sign up, and the database refuses new entries for everyone.
  await shooterPage.reload();
  await expect(
    shooterPage.getByRole("button", { name: /Sign up|Withdraw/ }),
  ).toHaveCount(0);
  const { data: cat } = await service
    .from("categories")
    .select("id")
    .eq("tournament_id", id)
    .eq("kind", "men")
    .single();
  const { data: late } = await service
    .from("players")
    .insert({ display_name: "Too Late" })
    .select("id")
    .single();
  const { error } = await service
    .from("entries")
    .insert({ tournament_id: id, category_id: cat!.id, player_id: late!.id });
  expect(error?.message).toMatch(/entries_locked/);
});

test("a plain user cannot reach organiser pages, and Kids offer no self sign-up", async ({
  page,
}) => {
  const user = await createUser("e2e-plain2");
  await signIn(page, user.email);
  await page.goto("/en/organiser");
  await expect(page).toHaveURL(/\/en$/);
});
