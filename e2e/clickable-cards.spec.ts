import { expect, test } from "@playwright/test";
import { createUser, seedLiveTournament, service, signIn } from "./helpers";

const baseURL = "http://localhost:3000";
const mobile = { viewport: { width: 390, height: 844 }, baseURL };

async function nameOf(id: string) {
  const { data } = await service
    .from("tournaments")
    .select("name")
    .eq("id", id)
    .single();
  return data!.name;
}

test("tapping anywhere on a tournament card opens its destination", async ({
  browser,
}) => {
  const owner = await createUser("e2e-cards", { organiser: true });
  const live = await seedLiveTournament(owner.id, [], 1);
  const finished = await seedLiveTournament(owner.id, [], 1);
  await service
    .from("tournaments")
    .update({ status: "finished" })
    .eq("id", finished.id);
  const { data: open } = await service
    .from("tournaments")
    .insert({
      name: `Open Cup ${live.id.slice(0, 6)}`,
      event_date: "2027-01-10",
      owner_id: owner.id,
    })
    .select("id, name")
    .single();
  await service
    .from("tournaments")
    .update({ status: "open" })
    .eq("id", open!.id);

  const page = await (await browser.newContext(mobile)).newPage();
  const card = async (name: string) => {
    await page.goto("/en/tournaments");
    return page.getByRole("listitem").filter({ hasText: name });
  };
  const tap = async (name: string) =>
    // the top-left corner of the card is plain padding, not the link
    (await card(name)).click({ position: { x: 6, y: 6 } });

  await tap(await nameOf(live.id));
  await expect(page).toHaveURL(
    new RegExp(`/tournaments/${live.id}/leaderboard$`),
  );

  await tap(await nameOf(finished.id));
  await expect(page).toHaveURL(new RegExp(`/tournaments/${finished.id}$`));

  await tap(open!.name);
  await expect(page).toHaveURL(new RegExp(`/tournaments/${open!.id}$`));

  // One link per card, plus the sign-up button on Open cards.
  await expect(
    (await card(await nameOf(live.id))).getByRole("link"),
  ).toHaveCount(1);
  const openCard = await card(open!.name);
  await expect(openCard.getByRole("link")).toHaveCount(2);

  // The sign-up button is its own control: it goes straight to the detail page.
  await openCard.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL(new RegExp(`/tournaments/${open!.id}$`));
});

test("a Draft card in the organiser list opens the organiser overview", async ({
  browser,
}) => {
  const owner = await createUser("e2e-cards-draft", { organiser: true });
  const { data: draft } = await service
    .from("tournaments")
    .insert({
      name: `Draft Cup ${crypto.randomUUID().slice(0, 6)}`,
      event_date: "2027-02-01",
      owner_id: owner.id,
    })
    .select("id, name")
    .single();
  const page = await (await browser.newContext(mobile)).newPage();
  await signIn(page, owner.email);
  await page.goto("/en/organiser");
  await page
    .getByRole("listitem")
    .filter({ hasText: draft!.name })
    .click({ position: { x: 6, y: 6 } });
  await expect(page).toHaveURL(new RegExp(`/organiser/${draft!.id}$`));
});

test("a clickable row is one link whose name is the item, and secondary controls keep working", async ({
  browser,
}) => {
  const page = await (await browser.newContext(mobile)).newPage();
  await page.goto("/en/dev/components");
  await expect(
    page.getByRole("link", { name: "Péter Kovács (clickable row)" }),
  ).toHaveCount(2);
  const link = page
    .getByRole("link", { name: "Whole card is the link" })
    .first();
  const card = page.locator('[data-slot="card"]').filter({ has: link }).first();
  // The link's ::after covers the card.
  const pos = await link.evaluate(
    (el) => getComputedStyle(el, "::after").position,
  );
  expect(pos).toBe("absolute");
  // Keyboard: one stop for the card link, then the secondary control.
  await link.focus();
  await page.keyboard.press("Tab");
  await expect(
    card.getByRole("link", { name: "Secondary action" }),
  ).toBeFocused();
  // Tapping the card body follows the link.
  await card.click({ position: { x: 6, y: 6 } });
  await expect(page).toHaveURL(/\/dev\/components$/);
});
