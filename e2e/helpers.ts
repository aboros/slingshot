import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Local Supabase stack (`supabase start`): connection details come from the
// CLI, so nothing secret is stored in the repo.
const status = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
) as { API_URL: string; SECRET_KEY: string };

const MAILPIT = "http://127.0.0.1:54324";

/** Service-role client for test setup and assertions only. */
export const service = createClient(status.API_URL, status.SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function latestLinkFor(email: string): Promise<string> {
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

/** Creates a confirmed user (optionally an admin) and returns its id. */
export async function createUser(
  label: string,
  roles: { admin?: boolean; organiser?: boolean } = {},
) {
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  if (roles.admin || roles.organiser) {
    await service
      .from("profiles")
      .update({
        is_admin: roles.admin ?? false,
        is_organiser: roles.organiser ?? false,
      })
      .eq("id", data.user.id);
  }
  return { id: data.user.id, email };
}

/** Signs in through the real magic-link flow (English UI). */
export async function signIn(page: Page, email: string) {
  await page.goto("/en/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  await page.goto(await latestLinkFor(email));
  await expect(page).toHaveURL(/\/en$/);
}
