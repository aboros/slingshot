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
    if (!(await el.isVisible())) continue; // e.g. inside the closed side sheet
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

test("loading: Button loading is busy and not clickable, skeletons are announced", async ({
  page,
}) => {
  await page.goto("/en/dev/components");
  const light = page.locator("#preview-light");
  const btn = light.getByTestId("btn-default-loading");
  await expect(btn).toHaveAttribute("aria-busy", "true");
  // aria-disabled (not the disabled attribute): keeps the variant look.
  await expect(btn).not.toHaveAttribute("disabled");
  await expect(btn.locator("svg")).toBeVisible();
  // Keeps its label and variant colours (not the disabled look).
  await expect(btn).toContainText("Loading default");
  expect(await btn.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe(
    "none",
  );
  // A loading region is a status with a screen-reader label.
  const region = light.getByRole("status").filter({ hasText: "Loading" });
  await expect(region.last()).toHaveAttribute("aria-busy", "true");
  await expect(
    light.getByRole("progressbar", { name: "Progress 40%" }),
  ).toHaveAttribute("aria-valuenow", "40");
});

test("loading: skeleton pulse and spinner stop under reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/dev/components");
  const skeleton = page.locator("#preview-light .skeleton-pulse").first();
  expect(
    await skeleton.evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
  const spinner = page.locator("#preview-light svg.animate-spin").first();
  expect(
    await spinner.evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});
