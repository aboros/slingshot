import { expect, test } from "@playwright/test";
import { createUser, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { baseURL, viewport: { width: 390, height: 844 } };

const tag = () =>
  Array.from(
    { length: 8 },
    () => "qwzxkjvy"[Math.floor(Math.random() * 8)],
  ).join("");

/** A Draft tournament with a Men category, owned by `ownerId`. */
async function seedTournament(ownerId: string, name: string) {
  const { data: t } = await service
    .from("tournaments")
    .insert({ name, event_date: "2026-12-20", owner_id: ownerId })
    .select("id")
    .single();
  const { data: men } = await service
    .from("categories")
    .insert({ tournament_id: t!.id, kind: "men", position: 0 })
    .select("id")
    .single();
  return { id: t!.id as string, menId: men!.id as string };
}

async function seedGuest(ownerId: string | null, name: string) {
  const { data } = await service
    .from("players")
    .insert({ display_name: name, country: "HU", owner_id: ownerId })
    .select("id")
    .single();
  return data!.id as string;
}

test("a guest created in the Add player sheet shows in My guests, can be edited and removed", async ({
  browser,
}) => {
  const org = await createUser("e2e-own-org", { organiser: true });
  const t = tag();
  const { id } = await seedTournament(org.id, `Own Cup ${t}`);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, org.email);

  // The menu has the entry.
  await page.goto("/en/guests");
  await expect(page.getByRole("heading", { name: "My guests" })).toBeVisible();

  // Create a guest through the sheet (it is owned by the creator).
  await page.goto(`/en/organiser/${id}/entries`);
  await page.getByRole("link", { name: "Add player" }).first().click();
  const sheet = page.getByRole("region", { name: "Add player" });
  await sheet
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`Own Guest ${t}`);
  await sheet.getByRole("button", { name: "Create and add to Men" }).click();
  await expect(sheet.getByText("Guest added.")).toBeVisible();

  // It is entered, so it cannot be removed; the detail says why.
  await page.goto("/en/guests");
  await page.getByRole("link", { name: new RegExp(`Own Guest ${t}`) }).click();
  await expect(page.getByText("Owner", { exact: true })).toBeVisible();
  await expect(page.getByText("You", { exact: true })).toBeVisible();
  await expect(page.getByText(/cannot be removed because/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove guest" }),
  ).toBeDisabled();

  // Edit the name.
  await page.getByLabel("Name").fill(`Own Guest ${t} Renamed`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Guest saved.")).toBeVisible();

  // A guest with no entries can be removed, after confirming.
  const loose = await seedGuest(org.id, `Loose ${t}`);
  await page.goto(`/en/guests/${loose}`);
  await expect(
    page.getByRole("button", { name: "Remove guest" }),
  ).toBeVisible();
  await page.getByText("I understand the guest is removed for good.").click();
  await page.getByRole("button", { name: "Remove guest" }).click();
  await expect(page.getByText("Guest removed.")).toBeVisible();
  const { data } = await service.from("players").select("id").eq("id", loose);
  expect(data).toEqual([]);

  // The list filters by name and by "Not entered yet".
  const idle = await seedGuest(org.id, `Idle ${t}`);
  await page.goto("/en/guests");
  await page.getByRole("button", { name: "Not entered yet" }).click();
  await expect(page.getByRole("link", { name: /Idle/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Renamed/ })).toHaveCount(0);
  await page.getByPlaceholder("Search your guests").fill(`idle ${t}`);
  await expect(page.getByRole("link", { name: /Idle/ })).toHaveCount(1);
  expect(idle).toBeTruthy();
});

test("another organiser cannot see a guest until it is entered in their tournament, and then only reads it", async ({
  browser,
}) => {
  const a = await createUser("e2e-own-a", { organiser: true });
  const b = await createUser("e2e-own-b", { organiser: true });
  const t = tag();
  const guest = await seedGuest(a.id, `Shared ${t}`);
  const sb = await seedTournament(b.id, `B Cup ${t}`);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, b.email);

  // Not visible: no detail, not in the picker.
  const res = await page.goto(`/en/guests/${guest}`);
  expect(res?.status()).toBe(404);
  await page.goto(`/en/organiser/${sb.id}/entries`);
  await page.getByRole("link", { name: "Add player" }).first().click();
  const sheet = page.getByRole("region", { name: "Add player" });
  await sheet
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`shared ${t}`);
  await expect(sheet.getByText(/No players found/)).toBeVisible();
  await expect(sheet.getByRole("listbox").getByRole("option")).toHaveCount(0);

  // Entered in B's tournament: B can pick it (chip names the owner) and read it.
  await service
    .from("entries")
    .insert({ tournament_id: sb.id, category_id: sb.menId, player_id: guest });
  await service
    .from("profiles")
    .update({ display_name: `Owner A ${t}` })
    .eq("id", a.id);
  await page.goto(`/en/organiser/${sb.id}/entries`);
  await page.getByRole("link", { name: "Add player" }).first().click();
  await sheet
    .getByRole("combobox", { name: "Search players by name" })
    .fill(`shared ${t}`);
  const row = sheet.getByRole("option", { name: new RegExp(`Shared ${t}`) });
  await expect(row.getByText(`Guest of Owner A ${t}`)).toBeVisible();
  await sheet.getByRole("button", { name: "My guests" }).click();
  await expect(sheet.getByRole("listbox").getByRole("option")).toHaveCount(0);

  await page.goto(`/en/guests/${guest}`);
  await expect(page.getByText(`Owner A ${t}`).first()).toBeVisible();
  await expect(page.getByLabel("Name")).toBeDisabled();
  await expect(page.getByText(/Ask Owner A/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
});

test("an admin sees owners, filters, transfers a guest, and the merge confirmation explains ownership", async ({
  browser,
}) => {
  const boss = await createUser("e2e-own-boss", { admin: true });
  const a = await createUser("e2e-own-adm-a", { organiser: true });
  const b = await createUser("e2e-own-adm-b", { organiser: true });
  const t = tag();
  await service
    .from("profiles")
    .update({ display_name: `Org A ${t}` })
    .eq("id", a.id);
  await service
    .from("profiles")
    .update({ display_name: `Org B ${t}` })
    .eq("id", b.id);
  const owned = await seedGuest(a.id, `Admin Owned ${t}`);
  const orphan = await seedGuest(null, `Admin Orphan ${t}`);
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, boss.email);

  await page.goto(`/en/admin/players?q=${t}`);
  await expect(page.getByText(`Owner: Org A ${t}`)).toBeVisible();
  await expect(page.getByText(/· No owner/)).toBeVisible();
  await page.getByRole("link", { name: "No owner", exact: true }).click();
  await expect(page.getByRole("link", { name: /Admin Orphan/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Admin Owned/ })).toHaveCount(0);

  // Transfer the owned guest to B.
  await page.goto(`/en/admin/players/${owned}`);
  await page.getByRole("link", { name: "Transfer ownership" }).click();
  await page
    .getByLabel("Transfer to")
    .selectOption({ label: `Org B ${t} (organiser)` });
  await page.getByText(`Org A ${t} loses edit rights on this guest`).click();
  await page.getByRole("button", { name: "Transfer" }).click();
  await expect(page.getByText("Ownership transferred.")).toBeVisible();
  const { data } = await service
    .from("players")
    .select("owner_id")
    .eq("id", owned)
    .single();
  expect(data?.owner_id).toBe(b.id);

  // Merge confirmation: ownership note.
  await page.goto(`/en/admin/players/${orphan}?target=${owned}`);
  await expect(page.getByText(/the removed player/)).toBeVisible();
  await expect(page.getByText(`Org B ${t}`).first()).toBeVisible();
});
