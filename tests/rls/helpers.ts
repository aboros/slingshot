import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";

// Connection details come from the running local stack, so no secrets are
// stored in the repo. Requires `supabase start`.
const status = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

export const API_URL = status.API_URL;
export const PUBLISHABLE_KEY = status.PUBLISHABLE_KEY;

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses RLS (service role). For test setup and assertions only. Triggers still run. */
export const admin: SupabaseClient = createClient(
  status.API_URL,
  status.SECRET_KEY,
  opts,
);

export function anonClient(): SupabaseClient {
  return createClient(status.API_URL, status.PUBLISHABLE_KEY, opts);
}

export type TestUser = { id: string; email: string; client: SupabaseClient };

type Roles = { admin?: boolean; organiser?: boolean };

/** Creates a confirmed user and returns a client signed in as that user. */
export async function createUser(
  label: string,
  roles: Roles = {},
): Promise<TestUser> {
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");

  if (roles.admin || roles.organiser) {
    const { error: roleError } = await admin
      .from("profiles")
      .update({
        is_admin: roles.admin ?? false,
        is_organiser: roles.organiser ?? false,
      })
      .eq("id", data.user.id);
    if (roleError) throw roleError;
  }

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  return { id: data.user.id, email, client };
}

export async function deleteUser(user: TestUser): Promise<void> {
  await admin.auth.admin.deleteUser(user.id);
}

export type Status = "draft" | "open" | "live" | "finished";

/** Moves a tournament forward (as the system, which may make any legal change). */
export async function advance(tournamentId: string, to: Status) {
  const order: Status[] = ["draft", "open", "live", "finished"];
  const { data } = await admin
    .from("tournaments")
    .select("status")
    .eq("id", tournamentId)
    .single();
  let i = order.indexOf(data!.status as Status);
  while (i < order.indexOf(to)) {
    i += 1;
    const { error } = await admin
      .from("tournaments")
      .update({ status: order[i] })
      .eq("id", tournamentId);
    if (error) throw error;
  }
}

export type Setup = {
  tournamentId: string;
  menId: string; // generic men category
  kidsId: string; // generic kids category
  customId: string; // custom category
};

/**
 * A draft tournament owned by `owner` with a Men, a Kids and a custom
 * category, each with 2 rounds of 3 targets (round 1 x1, round 2 x2).
 */
export async function setupTournament(owner: TestUser): Promise<Setup> {
  const { data: t, error } = await admin
    .from("tournaments")
    .insert({
      name: `T ${crypto.randomUUID()}`,
      event_date: "2026-11-07",
      owner_id: owner.id,
    })
    .select("id")
    .single();
  if (error) throw error;

  const cats = [
    { tournament_id: t.id, kind: "men" },
    { tournament_id: t.id, kind: "kids" },
    { tournament_id: t.id, name: "Long range" },
  ];
  const { data: c, error: cerr } = await admin
    .from("categories")
    .insert(cats)
    .select("id, kind, name");
  if (cerr) throw cerr;

  for (const cat of c!) {
    const { error: rerr } = await admin.from("rounds").insert([
      {
        category_id: cat.id,
        round_number: 1,
        target_line: [8, 7, 6],
        multiplier: 1,
      },
      {
        category_id: cat.id,
        round_number: 2,
        target_line: [5, 4, 3],
        multiplier: 2,
      },
    ]);
    if (rerr) throw rerr;
    const { error: perr } = await admin.from("category_points").insert(
      [3, 4, 5, 6, 7, 8].map((target_type, i) => ({
        category_id: cat.id,
        target_type,
        points: [15, 10, 8, 6, 4, 2][i],
      })),
    );
    if (perr) throw perr;
  }
  return {
    tournamentId: t.id,
    menId: c!.find((x) => x.kind === "men")!.id,
    kidsId: c!.find((x) => x.kind === "kids")!.id,
    customId: c!.find((x) => x.name === "Long range")!.id,
  };
}

export async function createPlayer(
  displayName = "Guest",
  extra: Record<string, unknown> = {},
): Promise<string> {
  const { data, error } = await admin
    .from("players")
    .insert({ display_name: displayName, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export async function createEntry(
  tournamentId: string,
  categoryId: string,
  playerId?: string,
): Promise<string> {
  const player = playerId ?? (await createPlayer());
  const { data, error } = await admin
    .from("entries")
    .insert({
      tournament_id: tournamentId,
      category_id: categoryId,
      player_id: player,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Postgres error text, for readable negative assertions. */
export function failure(result: { error: { message: string } | null }) {
  return result.error?.message ?? "";
}

export type Scenario = Setup & {
  owner: TestUser;
  scorer: TestUser; // assigned scorer
  outsider: TestUser; // signed in, not assigned
  entryId: string; // an entry in the Men category
};

/** A tournament with an owner (organiser), an assigned scorer and an entry. */
export async function scenario(to: Status = "live"): Promise<Scenario> {
  const owner = await createUser("owner", { organiser: true });
  const scorer = await createUser("scorer");
  const outsider = await createUser("outsider");
  const s = await setupTournament(owner);
  const { error } = await admin
    .from("tournament_scorers")
    .insert({ tournament_id: s.tournamentId, user_id: scorer.id });
  if (error) throw error;
  const entryId = await createEntry(s.tournamentId, s.menId);
  await advance(s.tournamentId, to);
  return { ...s, owner, scorer, outsider, entryId };
}

export function shot(s: Scenario, position: number, hit = true, round = 1) {
  return {
    tournament_id: s.tournamentId,
    entry_id: s.entryId,
    round_number: round,
    position,
    hit,
  };
}
