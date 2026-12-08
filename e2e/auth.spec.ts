import { expect, test } from "@playwright/test";

// Local Supabase email inbox (Mailpit). Requires `supabase start`.
const MAILPIT = "http://127.0.0.1:54324";

async function latestLinkFor(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (messages.length > 0) {
      const res = await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      const { HTML } = (await res.json()) as { HTML: string };
      const match = HTML.match(/href="([^"]*\/auth\/confirm[^"]*)"/);
      if (match) return match[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No sign-in email arrived for ${email}`);
}

test("language switcher changes the locale in the URL", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.getByRole("link", { name: "Magyar" }).click();
  await expect(page).toHaveURL(/\/hu$/);
  await expect(page.getByRole("link", { name: "Belépés" })).toBeVisible();
});

test("a user can sign in with a magic link and sees their roles", async ({
  page,
}) => {
  const email = `e2e-${Date.now()}@example.test`;

  await page.goto("/hu/login");
  await page.getByLabel("E-mail-cím").fill(email);
  await page.getByRole("button", { name: "Belépési link küldése" }).click();
  await expect(page.getByText("Nézd meg a postaládádat")).toBeVisible();

  await page.goto(await latestLinkFor(email));

  // The link lands on the Hungarian home page, signed in, with no roles.
  await expect(page).toHaveURL(/\/hu$/);
  await expect(page.getByText(`Bejelentkezve: ${email}`)).toBeVisible();
  await expect(page.getByText("Nincs külön szerepköröd")).toBeVisible();

  await page.getByRole("button", { name: "Kilépés" }).click();
  await expect(page.getByRole("link", { name: "Belépés" })).toBeVisible();
});

test("an invalid sign-in link shows an explanation", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=nope&type=email&next=/en");
  await expect(page).toHaveURL(/\/en\/login\?error=link/);
  // Next.js production builds add their own role="alert" route announcer, so
  // select the error message by its text, not by role alone.
  await expect(
    page.getByRole("alert").filter({ hasText: "invalid or has expired" }),
  ).toBeVisible();
});
