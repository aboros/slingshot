import { expect, test, type Page } from "@playwright/test";
import { createUser, signIn } from "./helpers";

const slot = (page: Page) => page.locator("[data-status-slot]");

test("a message sits between header and content, closes by button, is replaced, and times out after 5 s", async ({
  page,
}) => {
  await page.goto("/en/dev/components");
  await page.getByRole("button", { name: "Show success" }).first().click();
  const msg = slot(page).getByRole("status");
  await expect(msg).toHaveText("Rules saved.");

  await page.waitForTimeout(400); // slide-in finished
  // Position: directly after the header, before <main>, full width.
  const [h, s, m, vw] = await Promise.all([
    page.locator("header").first().boundingBox(),
    slot(page).boundingBox(),
    page.locator("main").boundingBox(),
    page.evaluate(() => window.innerWidth),
  ]);
  expect(s!.y).toBeGreaterThanOrEqual(h!.y + h!.height - 1);
  expect(m!.y).toBeGreaterThanOrEqual(s!.y + s!.height - 1);
  expect(s!.width).toBeCloseTo(vw, -1);

  // A new message replaces the current one; errors are alerts.
  await page.getByRole("button", { name: "Show error" }).first().click();
  await expect(slot(page).getByRole("alert")).toHaveText("That did not work.");
  await expect(slot(page)).toHaveCount(1);

  // Closing removes it.
  await slot(page).getByRole("button", { name: "Close" }).click();
  await expect(slot(page)).toHaveCount(0);

  // Times out by itself.
  await page.getByRole("button", { name: "Show info" }).first().click();
  await expect(slot(page)).toBeVisible();
  await expect(slot(page)).toHaveCount(0, { timeout: 7000 });
});

test("hover pauses the timer", async ({ page }) => {
  await page.goto("/en/dev/components");
  await page.getByRole("button", { name: "Show warning" }).first().click();
  await slot(page).hover();
  await page.waitForTimeout(6000);
  await expect(slot(page)).toBeVisible();
  await page.mouse.move(0, 600);
  await expect(slot(page)).toHaveCount(0, { timeout: 7000 });
});

test("reduced motion fades instead of sliding, and still lasts 5 s", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/dev/components");
  await page.getByRole("button", { name: "Show success" }).first().click();
  const name = await slot(page).evaluate(
    (el) => getComputedStyle(el).animationName,
  );
  expect(name).toBe("status-fade-in");
  await expect(slot(page)).toBeVisible();
  await expect(slot(page)).toHaveCount(0, { timeout: 7000 });
});

test("a ?result= message shows once and is not repeated after a reload", async ({
  page,
}) => {
  const boss = await createUser("e2e-status", { admin: true });
  await signIn(page, boss.email);
  await page.goto("/en/admin/users?result=saved");
  await expect(slot(page).getByRole("status")).toHaveText("Roles updated.");
  await expect(page).not.toHaveURL(/result=/);
  await page.reload();
  await expect(page.locator("main")).toBeVisible();
  await expect(slot(page)).toHaveCount(0);

  await page.goto("/en/admin/users?result=ownAdmin");
  await expect(slot(page).getByRole("alert")).toBeVisible();
});
