import { expect, test } from "@playwright/test";
import { createUser, service, signIn, openSection } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { baseURL, viewport: { width: 390, height: 844 } };

async function newDraft(ownerId: string, name: string) {
  const { data: t } = await service
    .from("tournaments")
    .insert({ name, event_date: "2026-12-20", owner_id: ownerId })
    .select("id")
    .single();
  return t!.id as string;
}

test("copy the rules of Men into Women when adding a category, then edit them separately", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const org = await createUser("e2e-copy-org", { organiser: true });
  const id = await newDraft(
    org.id,
    `Copy Cup ${crypto.randomUUID().slice(0, 8)}`,
  );
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);

  // Men gets two rounds.
  await page.goto(`/en/organiser/${id}/rules`);
  await page.getByRole("link", { name: "+ Add" }).click();
  await page
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Men" });
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByRole("button", { name: "Add round" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("save-bar").getByText("Saved")).toBeVisible();

  // Women copies Men through the selectable cards.
  await page.getByRole("link", { name: "+ Add" }).click();
  await page
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Women" });
  await page.getByText("2 rounds · 0 WSA").click();
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText("Category added.")).toBeVisible();
  await expect(page.getByText("Rounds · 2")).toBeVisible();

  // Edit Women on its own: remove a round through the round editor. Men keeps two.
  await page.getByRole("button", { name: "Edit round 2" }).click();
  await page.getByRole("button", { name: "Remove round" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("save-bar").getByText("Saved")).toBeVisible();
  await expect(page.getByText("Rounds · 1")).toBeVisible();
  await page.getByRole("link", { name: "Men", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Men", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  await expect(page.getByText("Rounds · 2")).toBeVisible();

  // Copy from… into an existing category (Women gets Men's two rounds back).
  await page.getByRole("link", { name: "Women", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Women", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Copy from…" }).click();
  await page.getByText("2 rounds · 0 WSA").click();
  await page.getByText(/I understand this replaces/).click();
  await page.getByRole("button", { name: "Copy rules" }).click();
  await expect(page.getByText("Rules copied.")).toBeVisible();
  await expect(page.getByText("Rounds · 2")).toBeVisible();
});

test("add an existing player: search while typing, keyboard Enter adds, entered players are disabled", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const org = await createUser("e2e-pick-org", { organiser: true });
  const suffix = crypto.randomUUID().slice(0, 6);
  const id = await newDraft(org.id, `Pick Cup ${suffix}`);
  const { data: cat } = await service
    .from("categories")
    .insert({ tournament_id: id, kind: "men", position: 0 })
    .select("id")
    .single();
  await service.from("rounds").insert({
    category_id: cat!.id,
    round_number: 1,
    target_line: [8, 7, 6],
    multiplier: 1,
    is_wsa: false,
  });
  await service.from("players").insert([
    { display_name: `Kovács Péter ${suffix}`, country: "HU", owner_id: org.id },
    { display_name: `Kovács Anna ${suffix}`, country: "HU", owner_id: org.id },
  ]);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}/entries`);
  await page.getByRole("link", { name: "Add player" }).click();

  // Any word order, no accents, no page reload.
  const search = page.getByRole("combobox", { name: "Search players by name" });
  await search.fill(`peter kovacs ${suffix}`);
  await expect(
    page.getByRole("option", { name: /Kovács Péter/ }),
  ).toBeVisible();
  await expect(page.getByRole("option", { name: /Kovács Anna/ })).toHaveCount(
    0,
  );
  await expect(page.getByText("1 match")).toBeVisible();

  // Enter adds the highlighted player.
  await search.press("Enter");
  await expect(page.getByText("Entry added.")).toBeVisible();
  const { data: entry } = await service
    .from("entries")
    .select("id")
    .eq("tournament_id", id);
  expect(entry).toHaveLength(1);

  // The same player is now shown as entered, with no Add button.
  await page
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`kovacs ${suffix}`);
  const done = page.getByRole("option", { name: /Kovács Péter/ });
  await expect(done.getByText("Entered")).toBeVisible();
  await expect(done.getByRole("button", { name: "Add" })).toHaveCount(0);
  await expect(
    page
      .getByRole("option", { name: /Kovács Anna/ })
      .getByRole("button", { name: "Add" }),
  ).toBeVisible();
});

test("admin merge shows the direction, and linking a user who already has a player offers the merge", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const boss = await createUser("e2e-merge-admin", { admin: true });
  const holder = await createUser("e2e-merge-holder");
  const suffix = crypto.randomUUID().slice(0, 6);
  const name = `Merge Csaba ${suffix}`;
  const { data: account } = await service
    .from("players")
    .insert({ display_name: name, user_id: holder.id })
    .select("id")
    .single();
  const { data: legacy } = await service
    .from("players")
    .insert({
      display_name: name,
      legacy_id: 900000 + Math.floor(Math.random() * 99999),
    })
    .select("id, legacy_id")
    .single();
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, boss.email);

  // Linking fails because the user has a player: the merge is offered.
  await page.goto(`/en/admin/players/${legacy!.id}`);
  await page.locator("summary", { hasText: "Link to a user account" }).click();
  await page.getByLabel("User email").fill(holder.email);
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await expect(page.getByText("This user already has a player")).toBeVisible();
  await expect(
    page.getByText("EXISTING PLAYER", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Merge this record into it" }).click();

  // Two cards: the record that goes, and the one that stays.
  await expect(page.getByText("WILL BE REMOVED")).toBeVisible();
  await expect(page.getByText("STAYS", { exact: true })).toBeVisible();
  await expect(
    page.getByText(`Legacy ID ${legacy!.legacy_id}`).first(),
  ).toBeVisible();
  await page.getByText("I understand the direction").click();
  await page.getByRole("button", { name: "Merge players" }).click();
  await expect(page.getByText("Players merged.")).toBeVisible();
  const { data: gone } = await service
    .from("players")
    .select("id")
    .eq("id", legacy!.id);
  expect(gone).toHaveLength(0);
  const { data: stays } = await service
    .from("players")
    .select("legacy_id")
    .eq("id", account!.id)
    .single();
  expect(stays!.legacy_id).toBe(legacy!.legacy_id);
});

test("organiser screens fit a phone: no sideways overflow, 48px controls", async ({
  browser,
}) => {
  const org = await createUser("e2e-phone-org4", { organiser: true });
  const id = await newDraft(
    org.id,
    `Phone Cup ${crypto.randomUUID().slice(0, 6)}`,
  );
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  for (const path of [
    "",
    "/details",
    "/rules",
    "/entries",
    "/scorers",
    "/shots",
    "/audit",
  ]) {
    await page.goto(`/en/organiser/${id}${path}`);
    await expect(
      page.getByRole("navigation", { name: "Tournament sections" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth > window.innerWidth),
    ).toBe(false);
  }
  const tabs = page.getByRole("navigation", { name: "Tournament sections" });
  const status = tabs.getByRole("link", { name: "Status", exact: true });
  expect((await status.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(
    (await tabs.locator("summary").boundingBox())!.height,
  ).toBeGreaterThanOrEqual(48);
});

test("Status and Details tabs: Edit menu, save, duplicate and delete", async ({
  browser,
}) => {
  const org = await createUser("e2e-details-org", { organiser: true });
  const name = `Details Cup ${crypto.randomUUID().slice(0, 6)}`;
  const id = await newDraft(org.id, name);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);
  await page.goto(`/en/organiser/${id}`);
  await expect(page.locator('[aria-current="step"]')).toHaveText("Draft");

  // The Edit button lists the sections and takes the name of the current one.
  const tabs = page.getByRole("navigation", { name: "Tournament sections" });
  const trigger = tabs.locator("summary");
  await expect(trigger).toHaveText("Edit");
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(tabs.getByRole("link", { name: "Details" })).toBeHidden();
  await openSection(page, "Details");
  await expect(page).toHaveURL(new RegExp(`/organiser/${id}/details$`));
  await expect(trigger).toHaveText("Details");
  await expect(tabs.getByRole("link", { name: "Rules" })).toBeHidden();

  // Saving stays on Details.
  await page.getByLabel("Venue").fill("Main field");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/details/);

  await page.getByRole("link", { name: /Manage status/ }).click();
  await expect(page).toHaveURL(new RegExp(`/organiser/${id}$`));

  // Duplicate from its sheet, then delete the copy (a Draft).
  await page.goto(`/en/organiser/${id}/details`);
  await page.getByRole("button", { name: "Duplicate" }).click();
  await page
    .getByRole("dialog", { name: "Duplicate tournament" })
    .getByRole("button", { name: "Duplicate" })
    .click();
  await expect(page.getByText(/Tournament duplicated/)).toBeVisible();
  await openSection(page, "Details");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(
    `${name} (copy)`,
  );
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Delete tournament" });
  await sheet.locator("label", { hasText: /I understand/ }).click();
  await sheet.getByRole("button", { name: "Delete tournament" }).click();
  await expect(page).toHaveURL(/\/organiser(\?|$)/);
});

test("admin player searches find a name in any word order, without accents", async ({
  browser,
}) => {
  const boss = await createUser("e2e-search-admin", { admin: true });
  const tag = `q${crypto
    .randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 8)}x`;
  const name = `Csöngető Csaba ${tag}`;
  await service.from("players").insert({ display_name: name });
  const { data: other } = await service
    .from("players")
    .insert({ display_name: `Nagy Anna ${tag}` })
    .select("id")
    .single();
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, boss.email);

  // Admin → Players: given name first, family name first, no accents.
  for (const q of ["Csaba Csöngető", "Csöngető Csaba", "csongeto"]) {
    await page.goto(`/en/admin/players?q=${encodeURIComponent(`${q} ${tag}`)}`);
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText(`Nagy Anna ${tag}`)).toHaveCount(0);
  }

  // The merge search on a player page uses the same matching.
  for (const q of ["Csaba Csöngető", "csongeto"]) {
    await page.goto(
      `/en/admin/players/${other!.id}?mq=${encodeURIComponent(`${q} ${tag}`)}`,
    );
    await expect(page.getByText(name)).toBeVisible();
  }
});
