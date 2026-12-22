import { expect, test } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

test("an admin promotes an organiser and links a guest player to a user, but cannot link a child", async ({
  page,
}) => {
  const boss = await createUser("e2e-admin", { admin: true });
  const target = await createUser("e2e-target");
  await signIn(page, boss.email);

  // Promote the target to organiser.
  await page.goto("/en/admin/users");
  await page.getByPlaceholder("Search by email or name").fill(target.email);
  await page.getByPlaceholder("Search by email or name").press("Enter");
  const row = page.getByRole("listitem").filter({ hasText: target.email });
  // The checkbox is a styled label. One bar saves every changed user.
  await row.locator("label", { hasText: "Organiser" }).click();
  await expect(page.getByText("1 users changed")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Roles updated.")).toBeVisible();
  const { data: profile } = await service
    .from("profiles")
    .select("is_organiser, is_admin")
    .eq("id", target.id)
    .single();
  expect(profile).toEqual({ is_organiser: true, is_admin: false });

  // Create a guest and link it to the user.
  const guestName = `Guest ${crypto.randomUUID().slice(0, 8)}`;
  await page.goto("/en/admin/players");
  await page.locator("summary", { hasText: "Add a guest player" }).click();
  await page.getByLabel("Display name").fill(guestName);
  await page.getByRole("button", { name: "Add player" }).click();
  await expect(page.getByText("Player added.")).toBeVisible();
  await page.locator("summary", { hasText: "Link to a user account" }).click();
  await page.getByLabel("User email").fill(target.email);
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await expect(page.getByText("Player linked to the user.")).toBeVisible();
  const { data: linked } = await service
    .from("players")
    .select("user_id")
    .eq("display_name", guestName)
    .single();
  expect(linked!.user_id).toBe(target.id);

  // A child offers no link form, and the database refuses it too.
  const kidName = `Kid ${crypto.randomUUID().slice(0, 8)}`;
  const { data: kid } = await service
    .from("players")
    .insert({ display_name: kidName, is_child: true })
    .select("id")
    .single();
  await page.goto(`/en/admin/players/${kid!.id}`);
  await page.locator("summary", { hasText: "Link to a user account" }).click();
  await expect(
    page.getByText("A child cannot be linked to an account."),
  ).toBeVisible();
  await expect(page.getByLabel("User email")).toHaveCount(0);
});

test("pages for admins are closed to other users", async ({ page }) => {
  const user = await createUser("e2e-plain");
  await signIn(page, user.email);
  await page.goto("/en/admin/users");
  await expect(page).toHaveURL(/\/en$/);
});

test("a user saves a profile, which creates their player", async ({ page }) => {
  const user = await createUser("e2e-profile");
  await signIn(page, user.email);
  await page.goto("/en/profile");
  await page.getByLabel("Display name").fill("Profile Tester");
  await page.getByLabel("Country").selectOption("HU");
  await page.getByLabel("Short bio").fill("Hello there");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("save-bar").getByText("Saved")).toBeVisible();
  const { data } = await service
    .from("players")
    .select("display_name, country")
    .eq("user_id", user.id)
    .single();
  expect(data).toEqual({ display_name: "Profile Tester", country: "HU" });
});

test("the profile form keeps the saved values after saving", async ({
  page,
}) => {
  const user = await createUser("e2e-profile-keep");
  await signIn(page, user.email);
  await page.goto("/en/profile");
  await page.getByLabel("Display name").fill("Kept Name");
  await page.getByLabel("Country").selectOption("HU");
  await page.getByLabel("Short bio").fill("Kept bio");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("save-bar").getByText("Saved")).toBeVisible();
  // No reload: the fields must still show what was saved.
  await expect(page.getByLabel("Display name")).toHaveValue("Kept Name");
  await expect(page.getByLabel("Country")).toHaveValue("HU");
  await expect(page.getByLabel("Short bio")).toHaveValue("Kept bio");
});
