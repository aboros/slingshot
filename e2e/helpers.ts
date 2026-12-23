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

/** A Live Men tournament with two guest entries, `rounds` rounds (1 or 2) and the given scorers. Service role; test setup only. */
export async function seedLiveTournament(
  ownerId: string,
  scorerIds: string[],
  rounds: 1 | 2 = 1,
) {
  const suffix = crypto.randomUUID().slice(0, 8);
  const { data: t, error } = await service
    .from("tournaments")
    .insert({
      name: `Score Cup ${suffix}`,
      event_date: "2026-12-20",
      owner_id: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  const { data: cat } = await service
    .from("categories")
    .insert({ tournament_id: t.id, kind: "men" })
    .select("id")
    .single();
  await service.from("rounds").insert(
    [
      { round_number: 1, target_line: [8, 7, 6], multiplier: 1 },
      { round_number: 2, target_line: [5, 4, 3], multiplier: 2 },
    ]
      .slice(0, rounds)
      .map((r) => ({ category_id: cat!.id, ...r })),
  );
  await service.from("category_points").insert(
    [3, 4, 5, 6, 7, 8].map((target_type, i) => ({
      category_id: cat!.id,
      target_type,
      points: [15, 10, 8, 6, 4, 2][i],
    })),
  );
  const names = [`Alpha ${suffix}`, `Bravo ${suffix}`];
  const entries: string[] = [];
  for (const n of names) {
    const { data: p } = await service
      .from("players")
      .insert({ display_name: n })
      .select("id")
      .single();
    const { data: e } = await service
      .from("entries")
      .insert({
        tournament_id: t.id,
        category_id: cat!.id,
        player_id: p!.id,
      })
      .select("id")
      .single();
    entries.push(e!.id);
  }
  await service
    .from("tournament_scorers")
    .insert(scorerIds.map((user_id) => ({ tournament_id: t.id, user_id })));
  for (const status of ["open", "live"]) {
    const { error: e } = await service
      .from("tournaments")
      .update({ status })
      .eq("id", t.id);
    if (e) throw e;
  }
  return { id: t.id, names, entries };
}

/** A second category (Women, one round) with one entry; needs an Open tournament or a Live one set back to Open. */
export async function addWomenCategory(tournamentId: string) {
  const name = `Carla ${crypto.randomUUID().slice(0, 8)}`;
  const set = async (status: string) => {
    const { error } = await service
      .from("tournaments")
      .update({ status })
      .eq("id", tournamentId);
    if (error) throw error;
  };
  await set("open");
  const { data: cat, error } = await service
    .from("categories")
    .insert({ tournament_id: tournamentId, kind: "women", position: 1 })
    .select("id")
    .single();
  if (error) throw error;
  await service.from("rounds").insert({
    category_id: cat.id,
    round_number: 1,
    target_line: [8, 7, 6],
    multiplier: 1,
  });
  await service
    .from("category_points")
    .insert({ category_id: cat.id, target_type: 8, points: 2 });
  const { data: p } = await service
    .from("players")
    .insert({ display_name: name })
    .select("id")
    .single();
  const { data: e, error: entryError } = await service
    .from("entries")
    .insert({
      tournament_id: tournamentId,
      category_id: cat.id,
      player_id: p!.id,
    })
    .select("id")
    .single();
  if (entryError) throw entryError;
  await set("live");
  return { categoryId: cat.id, name, entryId: e.id };
}

/** Organiser section tabs: pick an entry of the Edit drop button. */
export async function openSection(page: Page, name: string) {
  const tabs = page.getByRole("navigation", { name: "Tournament sections" });
  await tabs.locator("summary").click();
  await tabs.getByRole("link", { name, exact: true }).click();
}
