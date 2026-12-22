import { expect, test, type Page } from "@playwright/test";
import { createUser, signIn } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { viewport: { width: 390, height: 844 }, baseURL };

const hamburger = (page: Page) => page.getByRole("button", { name: "Menu" });
const sheet = (page: Page) => page.getByRole("dialog", { name: "Menu" });

async function newPage(browser: import("@playwright/test").Browser) {
  return (await browser.newContext(mobile)).newPage();
}

test("signed out: sheet opens and closes by button, scrim and Escape, focus returns", async ({
  browser,
}) => {
  const page = await newPage(browser);
  await page.goto("/en");
  await expect(hamburger(page)).toHaveAttribute("aria-expanded", "false");

  await hamburger(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(hamburger(page)).toHaveAttribute("aria-expanded", "true");
  expect((await sheet(page).boundingBox())!.width).toBeCloseTo(292, -1);
  await expect(sheet(page).getByRole("link")).toHaveText([
    "Tournaments",
    "WSA ranking",
    "Sign in",
  ]);
  await expect(sheet(page).getByText("Admin")).toHaveCount(0);
  // focus is inside the sheet
  expect(
    await page.evaluate(() => !!document.activeElement?.closest("dialog")),
  ).toBe(true);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    "hidden",
  );

  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(hamburger(page)).toBeFocused();

  await hamburger(page).click();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
  await expect(hamburger(page)).toBeFocused();

  await hamburger(page).click();
  await page.mouse.click(20, 400); // the scrim, left of the sheet
  await expect(sheet(page)).toBeHidden();
});

test("a link tap navigates and closes the sheet, the current page is marked", async ({
  browser,
}) => {
  const page = await newPage(browser);
  await page.goto("/en/wsa");
  await hamburger(page).click();
  await expect(
    sheet(page).getByRole("link", { name: "WSA ranking" }),
  ).toHaveAttribute("aria-current", "page");
  await sheet(page).getByRole("link", { name: "Tournaments" }).click();
  await expect(page).toHaveURL(/\/en\/tournaments$/);
  await expect(sheet(page)).toBeHidden();
  await hamburger(page).click();
  await expect(
    sheet(page).getByRole("link", { name: "Tournaments" }),
  ).toHaveAttribute("aria-current", "page");
});

test("links match the role and sign in / sign out work from the sheet", async ({
  browser,
}) => {
  const admin = await createUser("e2e-menu-admin", { admin: true });
  const page = await newPage(browser);

  await page.goto("/en");
  await hamburger(page).click();
  await sheet(page).getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/login/);

  await signIn(page, admin.email);
  await hamburger(page).click();
  await expect(sheet(page).getByRole("link")).toHaveText([
    "Tournaments",
    "Organiser",
    "My guests",
    "WSA ranking",
    "Scoring",
    "Profile",
    "Users",
    "Players",
  ]);
  await expect(sheet(page).getByText("Admin", { exact: true })).toBeVisible();
  await sheet(page).getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/en/);
  await hamburger(page).click();
  await expect(
    sheet(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
});

test("a plain signed-in user sees only the basic links", async ({
  browser,
}) => {
  const user = await createUser("e2e-menu-user");
  const page = await newPage(browser);
  await signIn(page, user.email);
  await hamburger(page).click();
  await expect(sheet(page).getByRole("link")).toHaveText([
    "Tournaments",
    "WSA ranking",
    "Profile",
  ]);
});

test("at 1080p the sheet stays right-aligned with the same width", async ({
  browser,
}) => {
  const page = await (
    await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      baseURL,
    })
  ).newPage();
  await page.goto("/en");
  await hamburger(page).click();
  // Poll: the sheet slides in over 200ms.
  await expect
    .poll(async () => {
      const box = (await sheet(page).boundingBox())!;
      return [Math.round(box.width), Math.round(box.x + box.width)];
    })
    .toEqual([384, 1920]);
});
