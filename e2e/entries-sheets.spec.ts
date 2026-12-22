import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { baseURL, viewport: { width: 390, height: 844 } };

/** A Draft tournament with Men and Kids, and two players to add. */
async function seed(ownerId: string) {
  const suffix = Array.from(
    { length: 8 },
    () => "qwzxkjvy"[Math.floor(Math.random() * 8)],
  ).join("");
  const { data: t } = await service
    .from("tournaments")
    .insert({
      name: `Sheet Cup ${suffix}`,
      event_date: "2026-12-20",
      owner_id: ownerId,
    })
    .select("id")
    .single();
  const { data: men } = await service
    .from("categories")
    .insert({ tournament_id: t!.id, kind: "men", position: 0 })
    .select("id")
    .single();
  await service
    .from("categories")
    .insert({ tournament_id: t!.id, kind: "kids", position: 1 });
  await service.from("players").insert([
    { display_name: `Kovács Péter ${suffix}`, country: "HU" },
    { display_name: `Kovács Anna ${suffix}`, country: "HU" },
  ]);
  return { id: t!.id as string, menId: men!.id as string, suffix };
}

test("sheets open and close in the browser, and the URL follows", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org", { organiser: true });
  const { id, menId } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  const men = page.locator("details", {
    has: page.locator("summary", { hasText: "Entered in Men" }),
  });
  await expect(men.getByRole("link", { name: "Add user" })).toBeVisible();
  // Let the screen finish hydrating and loading the names.
  await page.waitForTimeout(800);

  // Opening and closing do not ask the server for a page.
  const pageRequests: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "document" || r.headers()["rsc"])
      pageRequests.push(r.url());
  });
  const user = page.getByRole("region", { name: "Add user" });
  await men.getByRole("link", { name: "Add user" }).click();
  await expect(user).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`add=user&cat=${menId}`));
  await user.getByRole("link", { name: "Close" }).click();
  await expect(user).toHaveCount(0);
  await expect(page).not.toHaveURL(/add=/);
  await men.getByRole("link", { name: "Add guest" }).click();
  const guest = page.getByRole("region", { name: "Add guest" });
  await expect(guest).toBeVisible();
  await guest.getByRole("link", { name: "Back", exact: true }).click();
  await expect(guest).toHaveCount(0);
  expect(pageRequests).toEqual([]);

  // The browser Back button closes a sheet; Forward opens it again.
  await men.getByRole("link", { name: "Add user" }).click();
  await expect(user).toBeVisible();
  await page.goBack();
  await expect(user).toHaveCount(0);
  await page.goForward();
  await expect(user).toBeVisible();

  // A reload of the sheet URL shows the sheet.
  await page.reload();
  await expect(user).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Search players by name" }),
  ).toBeFocused();
});

test("adding and removing update the list at once, and stay saved", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org2", { organiser: true });
  const { id, suffix } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  await page.getByRole("link", { name: "Add user" }).first().click();
  const user = page.getByRole("region", { name: "Add user" });
  await user
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`anna kovacs ${suffix}`);
  const row = user.getByRole("option", { name: /Kovács Anna/ });
  await row.getByRole("button", { name: "Add" }).click();
  await expect(row.getByText("Entered")).toBeVisible();
  await expect(user.getByText("Entry added.")).toBeVisible();

  // Back closes the sheet at once and the list already shows the entry.
  await user.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByText("Entered in Men · 1")).toBeVisible();
  await expect(
    page.getByRole("listitem").getByText(/Kovács Anna/),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByText("Entered in Men · 1")).toBeVisible();

  // Remove: gone at once, and gone after a reload.
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Entered in Men · 0")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Entered in Men · 0")).toBeVisible();
  const { data } = await service
    .from("entries")
    .select("id")
    .eq("tournament_id", id);
  expect(data).toHaveLength(0);
});

test("guests can be added in a row and are searchable at once", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org3", { organiser: true });
  const { id, suffix } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  await page.waitForTimeout(800);
  await page.getByRole("link", { name: "Add guest" }).first().click();
  const guest = page.getByRole("region", { name: "Add guest" });
  for (const n of ["One", "Two"]) {
    await guest.getByLabel("Display name").fill(`Guest ${n} ${suffix}`);
    await guest.getByRole("button", { name: "Add guest" }).click();
    await expect(guest.getByText("Guest added.")).toBeVisible();
    // The form is empty again for the next guest.
    await expect(guest.getByLabel("Display name")).toHaveValue("");
  }
  await guest.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByText("Entered in Men · 2")).toBeVisible();

  // The new guest shows up in the Add user search without reloading.
  await page.getByRole("link", { name: "Add user" }).first().click();
  const user = page.getByRole("region", { name: "Add user" });
  await user
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`guest two ${suffix}`);
  await expect(
    user.getByRole("option", { name: /Guest Two/ }).getByText("Entered"),
  ).toBeVisible();
});

test("a locked tournament has no sheets and no add or remove controls", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org4", { organiser: true });
  const { id } = await seedLiveTournament(org.id, []);
  const { data: cat } = await service
    .from("categories")
    .select("id")
    .eq("tournament_id", id)
    .single();
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries?add=guest&cat=${cat!.id}`);
  await expect(page.getByText(/Entries are locked/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Add guest" })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /^Add (user|guest)$/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);
});
