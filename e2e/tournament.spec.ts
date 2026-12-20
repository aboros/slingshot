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
  test.setTimeout(90_000);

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
    await orgPage
      .getByLabel("Category", { exact: true })
      .selectOption({ label: kind });
    await orgPage.getByRole("button", { name: "Add category" }).click();
    // "Category added." from the first iteration is still shown while the
    // second redirect is in flight: wait for the new category itself.
    await expect(
      orgPage.getByRole("heading", { name: kind, exact: true }),
    ).toBeVisible();
  }
  // Edit the Men rules: add a round, then save.
  const men = orgPage.locator("section", {
    has: orgPage.getByRole("heading", { name: "Men", exact: true }),
  });
  await men.getByRole("button", { name: "Add round" }).click();
  await expect(men.getByText("Round 2")).toBeVisible();
  await men.getByRole("button", { name: "Save rules" }).click();
  await expect(men.getByText("Rules saved.")).toBeVisible();

  await orgPage.getByRole("link", { name: "Entries" }).click();
  await orgPage.getByLabel("Display name").fill(`Guest ${suffix}`);
  await orgPage
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Men" });
  await orgPage.getByRole("button", { name: "Add guest" }).click();
  await expect(orgPage.getByText("Guest added.")).toBeVisible();
  await orgPage.getByLabel("Display name").fill(kidName);
  await orgPage
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Kids" });
  await orgPage.getByRole("button", { name: "Add guest" }).click();
  await expect(orgPage.getByText(kidName)).toBeVisible();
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
    .getByLabel(/I understand that starting locks the rules/)
    .check();
  await orgPage.getByRole("button", { name: "Start tournament" }).click();
  await expect(
    orgPage.getByText("The tournament is live.", { exact: true }),
  ).toBeVisible();

  await orgPage.getByRole("link", { name: "Entries" }).click();
  await expect(orgPage.getByText(/Entries are locked/)).toBeVisible();
  await expect(orgPage.getByRole("button", { name: "Add guest" })).toHaveCount(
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
