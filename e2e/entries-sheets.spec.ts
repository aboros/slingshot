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
    {
      display_name: `Kovács Péter ${suffix}`,
      country: "HU",
      owner_id: ownerId,
    },
    { display_name: `Kovács Anna ${suffix}`, country: "HU", owner_id: ownerId },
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
  await expect(men.getByRole("link", { name: "Add player" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /^Add (user|guest)$/ }),
  ).toHaveCount(0);
  // Let the screen finish hydrating and loading the names.
  await page.waitForTimeout(800);

  // Opening and closing do not ask the server for a page.
  const pageRequests: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "document" || r.headers()["rsc"])
      pageRequests.push(r.url());
  });
  const user = page.getByRole("region", { name: "Add player" });
  await men.getByRole("link", { name: "Add player" }).click();
  await expect(user).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`add=player&cat=${menId}`));
  await user.getByRole("link", { name: "Close" }).click();
  await expect(user).toHaveCount(0);
  await expect(page).not.toHaveURL(/add=/);
  await men.getByRole("link", { name: "Add player" }).click();
  await expect(user).toBeVisible();
  await user.getByRole("link", { name: "Back", exact: true }).click();
  await expect(user).toHaveCount(0);
  expect(pageRequests).toEqual([]);

  // The browser Back button closes a sheet; Forward opens it again.
  await men.getByRole("link", { name: "Add player" }).click();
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
  await page.getByRole("link", { name: "Add player" }).first().click();
  const user = page.getByRole("region", { name: "Add player" });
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

test("guests can be created in a row and are searchable at once", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org3", { organiser: true });
  const { id, suffix } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  await page.waitForTimeout(800);
  await page.getByRole("link", { name: "Add player" }).first().click();
  const sheet = page.getByRole("region", { name: "Add player" });
  const search = sheet.getByRole("combobox", {
    name: "Search players by name",
  });
  // Empty search: a hint and no form yet.
  await expect(sheet.getByText(/Type a name to find players/)).toBeVisible();
  await expect(sheet.getByLabel("Display name")).toHaveCount(0);
  for (const n of ["One", "Two"]) {
    await search.fill(`Guest ${n} ${suffix}`);
    await expect(sheet.getByText(/No players found/)).toBeVisible();
    await expect(sheet.getByLabel("Display name")).toHaveValue(
      `Guest ${n} ${suffix}`,
    );
    await sheet.getByRole("button", { name: "Create and add to Men" }).click();
    await expect(sheet.getByText("Guest added.")).toBeVisible();
    // Back to an empty search for the next player.
    await expect(search).toHaveValue("");
    await expect(sheet.getByLabel("Display name")).toHaveCount(0);
  }
  await sheet.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByText("Entered in Men · 2")).toBeVisible();

  // The new guest shows up in the search without reloading.
  await page.getByRole("link", { name: "Add player" }).first().click();
  await search.fill(`guest two ${suffix}`);
  await expect(
    sheet.getByRole("option", { name: /Guest Two/ }).getByText("Entered"),
  ).toBeVisible();
});

test("a new player can be created although there are matches", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org5", { organiser: true });
  const { id, suffix } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  await page.getByRole("link", { name: "Add player" }).first().click();
  const sheet = page.getByRole("region", { name: "Add player" });
  await sheet
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`kovacs ${suffix}`);
  await expect(sheet.getByRole("option")).toHaveCount(2);
  // No guest form while there are matches; the quiet row opens it.
  await expect(sheet.getByLabel("Display name")).toHaveCount(0);
  await sheet.getByRole("button", { name: /Create a new player/ }).click();
  const create = page.getByRole("region", { name: "Create new player" });
  await expect(create.getByLabel("Display name")).toHaveValue(
    `kovacs ${suffix}`,
  );
  // The back link returns to the two matches.
  await create.getByRole("button", { name: /Back to 2 matches/ }).click();
  await expect(page.getByRole("region", { name: "Add player" })).toBeVisible();
  await expect(sheet.getByRole("option")).toHaveCount(2);

  await sheet.getByRole("button", { name: /Create a new player/ }).click();
  await create.getByLabel("Display name").fill(`Kovács Third ${suffix}`);
  await create.getByRole("button", { name: "Create and add to Men" }).click();
  // Back in the search view, ready for the next player.
  await expect(sheet.getByText("Guest added.")).toBeVisible();
  const { data } = await service
    .from("players")
    .select("id")
    .eq("display_name", `Kovács Third ${suffix}`);
  expect(data).toHaveLength(1);
});

test("the old add=user and add=guest links open the Add player sheet", async ({
  browser,
}) => {
  const org = await createUser("e2e-sheet-org6", { organiser: true });
  const { id, menId } = await seed(org.id);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  for (const kind of ["user", "guest"]) {
    await page.goto(`/en/organiser/${id}/entries?add=${kind}&cat=${menId}`);
    await expect(
      page.getByRole("region", { name: "Add player" }),
    ).toBeVisible();
  }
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
  await page.goto(`/en/organiser/${id}/entries?add=player&cat=${cat!.id}`);
  await expect(page.getByText(/Entries are locked/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Add player" })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /^Add (player|user|guest)$/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);
});
