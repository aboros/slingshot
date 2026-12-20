import { expect, test } from "@playwright/test";

// The developer-only preview page (/dev/components) shows every shared
// component in a light and a dark column. The e2e server sets
// COMPONENT_PREVIEW=1 so it also renders in the production build.

test("tokens: dark column uses the dark palette and light the light one", async ({
  page,
}) => {
  await page.goto("/en/dev/components");
  const bg = (id: string) =>
    page
      .locator(`#${id}`)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg("preview-light")).toBe("rgb(255, 255, 255)");
  expect(await bg("preview-dark")).toBe("rgb(11, 18, 32)");
});

test("touch sizes: scoring targets are at least 48px, Hit and Miss at least 88px", async ({
  page,
}) => {
  await page.goto("/en/dev/components");
  const light = page.locator("#preview-light");
  const height = async (name: string) =>
    (await light
      .getByRole("button", { name, exact: true })
      .first()
      .boundingBox())!.height;
  expect(await height("Hit")).toBeGreaterThanOrEqual(88);
  expect(await height("Miss")).toBeGreaterThanOrEqual(88);
  expect(await height("Primary")).toBeGreaterThanOrEqual(48);
  for (const el of await light.locator("[data-slot=button]").all()) {
    expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
});

test("status is not shown by colour alone", async ({ page }) => {
  await page.goto("/en/dev/components");
  await expect(
    page.locator("#preview-light").getByText("Live", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.locator("#preview-light").getByText("Done").first(),
  ).toBeVisible();
});

test("button states: disabled is not clickable, keyboard focus shows a ring, pressed is inset", async ({
  page,
}) => {
  await page.goto("/en/dev/components");
  const light = page.locator("#preview-light");

  // Disabled: a real disabled button swallows clicks.
  const disabled = light.getByTestId("btn-default-disabled");
  await disabled.evaluate((el) =>
    el.addEventListener("click", () => el.setAttribute("data-clicked", "1")),
  );
  await expect(disabled).toBeDisabled();
  await disabled.click({ force: true });
  await expect(disabled).not.toHaveAttribute("data-clicked", "1");

  // Keyboard focus: outer ring with a page-colour gap (two box-shadow layers).
  const live = light
    .getByRole("button", { name: "default", exact: true })
    .first();
  await page.keyboard.press("Tab");
  await live.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(live).toBeFocused();
  // transition-all: wait for the ring to finish animating in
  const ringOf = () => live.evaluate((el) => getComputedStyle(el).boxShadow);
  await expect.poll(ringOf).toContain("rgb(255, 255, 255)");
  await expect.poll(ringOf).toContain("rgb(29, 78, 216)");
  const ring = await ringOf();
  expect(ring).not.toContain("inset");

  // Forced pressed state: inset frame, no outer ring.
  const pressedEl = light.getByTestId("btn-default-pressed");
  await expect
    .poll(() => pressedEl.evaluate((el) => getComputedStyle(el).boxShadow))
    .toContain("inset");
});
