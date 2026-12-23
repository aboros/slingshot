import { expect, test } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";

test("points per target: a field can be emptied, keeps no leading zero and saves what was typed", async ({
  browser,
}) => {
  const org = await createUser("e2e-points", { organiser: true });
  const { data: t } = await service
    .from("tournaments")
    .insert({
      name: `Points Cup ${crypto.randomUUID().slice(0, 8)}`,
      event_date: "2026-12-20",
      owner_id: org.id,
    })
    .select("id")
    .single();
  const { data: cat } = await service
    .from("categories")
    .insert({ tournament_id: t!.id, kind: "men" })
    .select("id")
    .single();
  await service.from("rounds").insert({
    category_id: cat!.id,
    round_number: 1,
    target_line: [8, 7, 6],
    multiplier: 1,
  });

  const page = await (await browser.newContext({ baseURL })).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${t!.id}/rules`);
  await page.locator("summary", { hasText: "Points per target" }).click();
  // No points are stored for this category, so every field starts at 0.
  const field = page.getByRole("textbox", { name: "8 cm" });
  const save = page.getByTestId("save-bar");
  await expect(field).toHaveValue("0");

  // It can be emptied and stays empty while it has focus.
  await field.fill("");
  await expect(field).toHaveValue("");
  await field.blur();
  await expect(field).toHaveValue("0");

  // Typing after the 0 leaves no leading zero.
  await field.focus();
  await field.press("End");
  await field.pressSequentially("5");
  await expect(field).toHaveValue("5");
  await expect(save).toBeVisible();

  // Only whole numbers from 0 to 1000 are accepted.
  await field.pressSequentially("x.-");
  await expect(field).toHaveValue("5");
  await field.fill("1001");
  await expect(field).toHaveValue("5");

  // Back at the starting value, there is nothing to save.
  await field.fill("0");
  // The bar is moved off screen rather than hidden, so read its state.
  await expect(save).toHaveAttribute("data-state", "hidden");

  // Discard resets what the field shows.
  await field.fill("12");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(field).toHaveValue("0");

  await field.fill("15");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(save.getByText("Saved")).toBeVisible();
  await page.reload();
  await page.locator("summary", { hasText: "Points per target" }).click();
  await expect(field).toHaveValue("15");
});
