import { expect, test } from "@playwright/test";

import { latestLinkFor } from "./helpers";

test("language switcher changes the locale in the URL", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.getByText("EN", { exact: true }).click();
  await page.getByRole("link", { name: "Magyar" }).click();
  await expect(page).toHaveURL(/\/hu$/);
  await expect(page.getByRole("link", { name: "Belépés" })).toBeVisible();
});

test("a user can sign in with a magic link and sees their roles", async ({
  page,
}) => {
  const email = `e2e-${Date.now()}@example.test`;

  await page.goto("/hu/login");
  await page.getByLabel("E-mail-cím").fill(email);
  await page.getByRole("button", { name: "Belépési link küldése" }).click();
  await expect(page.getByText("Nézd meg a postaládádat")).toBeVisible();

  await page.goto(await latestLinkFor(email));

  // The link lands on the Hungarian home page, signed in, with no roles.
  await expect(page).toHaveURL(/\/hu$/);
  await expect(page.getByText(`Bejelentkezve: ${email}`)).toBeVisible();
  await expect(page.getByText("Nincs külön szerepköröd")).toBeVisible();

  await page.getByRole("button", { name: "Kilépés" }).click();
  await expect(page.getByRole("link", { name: "Belépés" })).toBeVisible();
});

test("an invalid sign-in link shows an explanation", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=nope&type=email&next=/en");
  await expect(page).toHaveURL(/\/en\/login\?error=link/);
  // Next.js production builds add their own role="alert" route announcer, so
  // select the error message by its text, not by role alone.
  await expect(
    page.getByRole("alert").filter({ hasText: "invalid or has expired" }),
  ).toBeVisible();
});
