import { expect, test } from "@playwright/test";
import { createUser, signIn } from "./helpers";

test("the save bar shows only for unsaved changes and marks changed fields", async ({
  page,
}) => {
  const user = await createUser("e2e-save-bar");
  await signIn(page, user.email);
  await page.goto("/en/profile");
  const bar = page.getByTestId("save-bar");
  await expect(bar).toHaveAttribute("data-state", "hidden");
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);

  // An edit opens the bar and marks the field (text tag, not colour alone).
  const name = page.getByLabel("Display name");
  await name.fill("Bar Tester");
  await expect(bar).toHaveAttribute("data-state", "info");
  await expect(bar).toContainText("Unsaved changes");
  await expect(name).toHaveAttribute("data-changed", "");

  // Discard reverts the field and slides the bar away.
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(name).not.toHaveValue("Bar Tester");
  await expect(bar).toHaveAttribute("data-state", "hidden");
  await expect(name).not.toHaveAttribute("data-changed", "");

  // Saving shows "Saved", then the bar goes away and nothing is marked.
  await name.fill("Bar Tester");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(bar).toContainText("Saved");
  await expect(bar).toHaveAttribute("data-state", "hidden");
  await expect(name).toHaveValue("Bar Tester");
  await expect(name).not.toHaveAttribute("data-changed", "");
});
