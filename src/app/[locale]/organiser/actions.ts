"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { localeOf, resultFor, str } from "@/lib/action-utils";
import { ALL_TARGETS } from "@/lib/targets";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isCountryCode } from "@/lib/countries";

const go = (locale: string, path: string, result: string | null) =>
  redirect({
    href: result ? { pathname: path, query: { result } } : path,
    locale,
  });

/** The Details tab, where the name, date, venue, copy and delete forms live. */
const detailsPath = (id: string) => `/organiser/${id}/details`;

const details = z.object({
  name: z.string().trim().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  venue: z.string().trim().max(200),
});
const readDetails = (f: FormData) =>
  details.safeParse({
    name: str(f, "name"),
    date: str(f, "date"),
    venue: str(f, "venue"),
  });

// ---------------------------------------------------------------------------
// Tournaments and lifecycle. Permissions and legal transitions are enforced by
// RLS and the tournaments_guard trigger; the UI only offers the right buttons.
// ---------------------------------------------------------------------------

export async function createTournament(formData: FormData) {
  const locale = localeOf(formData);
  const parsed = readDetails(formData);
  if (!parsed.success) return go(locale, "/organiser", "invalid");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const { data, error } = await supabase
    .from("tournaments")
    .insert({
      name: parsed.data.name,
      event_date: parsed.data.date,
      venue: parsed.data.venue || null,
      owner_id: auth!.claims!.sub,
    })
    .select("id")
    .single();
  if (error || !data) return go(locale, "/organiser", resultFor(error));
  return go(locale, `/organiser/${data.id}`, "created");
}

export async function updateTournament(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const parsed = readDetails(formData);
  if (!parsed.success) return go(locale, detailsPath(id), "invalid");
  const supabase = await createClient();
  const { error } = await supabase
    .from("tournaments")
    .update({
      name: parsed.data.name,
      event_date: parsed.data.date,
      venue: parsed.data.venue || null,
    })
    .eq("id", id);
  return go(locale, detailsPath(id), resultFor(error) ?? "saved");
}

export async function deleteTournament(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  if (formData.get("confirm") !== "on")
    return go(locale, detailsPath(id), "confirmNeeded");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data?.length)
    return go(locale, detailsPath(id), resultFor(error) ?? "error");
  return go(locale, "/organiser", "deleted");
}

export async function duplicateTournament(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const parsed = readDetails(formData);
  if (!parsed.success) return go(locale, detailsPath(id), "invalid");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("duplicate_tournament", {
    p_source: id,
    p_name: parsed.data.name,
    p_date: parsed.data.date,
  });
  if (error || !data) return go(locale, detailsPath(id), resultFor(error));
  return go(locale, `/organiser/${data}`, "duplicated");
}

export async function requestApproval(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const supabase = await createClient();
  const requested = formData.get("withdraw") !== "1";
  const { error } = await supabase.rpc("request_approval", {
    p_tournament: id,
    p_requested: requested,
  });
  return go(
    locale,
    `/organiser/${id}`,
    resultFor(error) ?? (requested ? "requested" : "withdrawn"),
  );
}

const transitions = {
  approve: ["open", "approved"],
  start: ["live", "started"],
  finish: ["finished", "finished"],
  reopen: ["live", "reopened"],
  undoStart: ["open", "startUndone"],
} as const;

async function transition(formData: FormData, kind: keyof typeof transitions) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  if (
    (kind === "start" || kind === "undoStart" || kind === "finish") &&
    formData.get("confirm") !== "on"
  ) {
    return go(locale, `/organiser/${id}`, "confirmNeeded");
  }
  const supabase = await createClient();
  const [status, ok] = transitions[kind];
  const { data, error } = await supabase
    .from("tournaments")
    .update({ status })
    .eq("id", id)
    .select("id");
  if (error || !data?.length)
    return go(locale, `/organiser/${id}`, resultFor(error) ?? "error");
  return go(locale, `/organiser/${id}`, ok);
}
export const approveTournament = async (f: FormData) =>
  transition(f, "approve");
export const startTournament = async (f: FormData) => transition(f, "start");
export const finishTournament = async (f: FormData) => transition(f, "finish");
export const reopenTournament = async (f: FormData) => transition(f, "reopen");
export const undoStartTournament = async (f: FormData) =>
  transition(f, "undoStart");

// ---------------------------------------------------------------------------
// Categories and rules
// ---------------------------------------------------------------------------

export async function addCategory(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const kind = str(formData, "kind");
  const name = str(formData, "name").trim();
  const path = `/organiser/${id}/rules`;
  if (
    kind === "custom"
      ? name.length < 1 || name.length > 100
      : !["men", "women", "kids"].includes(kind)
  ) {
    return go(locale, path, "invalid");
  }
  const copyFrom = str(formData, "copyFrom");
  if (copyFrom && !z.string().uuid().safeParse(copyFrom).success) {
    return go(locale, path, "invalid");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_category", {
    p_tournament: id,
    ...(kind === "custom"
      ? { p_name: name }
      : { p_kind: kind as "men" | "women" | "kids" }),
    // No source means "start from the starting rules".
    ...(copyFrom ? { p_copy_from: copyFrom } : {}),
  });
  if (error || !data) return go(locale, path, resultFor(error));
  return redirect({
    href: { pathname: path, query: { result: "categoryAdded", cat: data } },
    locale,
  });
}

/** Copy the rounds and points of another category into this one (a copy, not a link). */
export async function copyRules(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const to = str(formData, "categoryId");
  const from = str(formData, "from");
  const path = `/organiser/${id}/rules`;
  if (
    !z.string().uuid().safeParse(to).success ||
    !z.string().uuid().safeParse(from).success
  ) {
    return go(locale, path, "invalid");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("copy_category_rules", {
    p_from: from,
    p_to: to,
  });
  if (error) return go(locale, path, resultFor(error));
  return redirect({
    href: { pathname: path, query: { result: "rulesCopied", cat: to } },
    locale,
  });
}

export async function removeCategory(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const supabase = await createClient();
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", str(formData, "categoryId"));
  return go(
    locale,
    `/organiser/${id}/rules`,
    resultFor(error) ?? "categoryRemoved",
  );
}

const rules = z.object({
  points: z.record(z.string(), z.number().int().min(0).max(1000)),
  rounds: z
    .array(
      z.object({
        line: z
          .array(z.number().refine((n) => ALL_TARGETS.includes(n)))
          .min(1)
          .max(100),
        multiplier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        isWsa: z.boolean(),
      }),
    )
    .min(1)
    .max(100),
});

export type RulesState =
  { status: "idle" } | { status: "saved" } | { status: "error"; error: string };

export async function saveRules(
  _prev: RulesState,
  formData: FormData,
): Promise<RulesState> {
  let parsed;
  try {
    parsed = rules.parse(JSON.parse(str(formData, "rules")));
  } catch {
    return { status: "error", error: "invalid" };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_category_rules", {
    p_category: str(formData, "categoryId"),
    p_points: parsed.points,
    p_rounds: parsed.rounds.map((r) => ({
      line: r.line,
      multiplier: r.multiplier,
      is_wsa: r.isWsa,
    })),
  });
  if (error) return { status: "error", error: resultFor(error) ?? "error" };
  revalidatePath("/", "layout");
  return { status: "saved" };
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/**
 * Entries screen (client component): these actions return a result instead of
 * redirecting, so the screen can update at once without reloading the page.
 * `code` is a key of `Organiser.results` (success: entryAdded, guestAdded,
 * entryRemoved).
 */
export type EntryRow = {
  id: string;
  categoryId: string;
  playerId: string;
  name: string;
  country: string | null;
  isChild: boolean;
};
export type EntryResult = { code: string; entry?: EntryRow };

const ENTRY_COLUMNS =
  "id, category_id, player_id, players(display_name, country, is_child)";
type EntryDbRow = {
  id: string;
  category_id: string;
  player_id: string | null;
  players: {
    display_name: string;
    country: string | null;
    is_child: boolean;
  } | null;
};
const toEntryRow = (e: EntryDbRow): EntryRow => ({
  id: e.id,
  categoryId: e.category_id,
  playerId: e.player_id ?? "",
  name: e.players?.display_name ?? "",
  country: e.players?.country ?? null,
  isChild: e.players?.is_child ?? false,
});

const uuid = z.string().uuid();

export async function addEntryAction(input: {
  tournamentId: string;
  categoryId: string;
  playerId: string;
}): Promise<EntryResult> {
  const parsed = z
    .object({ tournamentId: uuid, categoryId: uuid, playerId: uuid })
    .safeParse(input);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entries")
    .insert({
      tournament_id: parsed.data.tournamentId,
      category_id: parsed.data.categoryId,
      player_id: parsed.data.playerId,
    })
    .select(ENTRY_COLUMNS)
    .single();
  if (error || !data) return { code: resultFor(error) ?? "error" };
  return { code: "entryAdded", entry: toEntryRow(data) };
}

const guest = z.object({
  tournamentId: uuid,
  categoryId: uuid,
  displayName: z.string().trim().min(1).max(100),
  country: z.string().refine((v) => v === "" || isCountryCode(v)),
  note: z.string().trim().max(1000),
});

export async function addGuestAction(input: {
  tournamentId: string;
  categoryId: string;
  displayName: string;
  country: string;
  note: string;
}): Promise<EntryResult> {
  const parsed = guest.safeParse(input);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { data: player, error } = await supabase
    .from("players")
    .insert({
      display_name: parsed.data.displayName,
      country: parsed.data.country || null,
    })
    .select("id")
    .single();
  if (error || !player) return { code: resultFor(error) ?? "error" };
  if (parsed.data.note)
    await supabase
      .from("player_private_notes")
      .upsert({ player_id: player.id, note: parsed.data.note });
  const { data, error: entryError } = await supabase
    .from("entries")
    .insert({
      tournament_id: parsed.data.tournamentId,
      category_id: parsed.data.categoryId,
      player_id: player.id,
    })
    .select(ENTRY_COLUMNS)
    .single();
  if (entryError || !data) return { code: resultFor(entryError) ?? "error" };
  return { code: "guestAdded", entry: toEntryRow(data) };
}

export async function removeEntryAction(input: {
  entryId: string;
}): Promise<EntryResult> {
  const parsed = uuid.safeParse(input.entryId);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entries")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { code: resultFor(error) ?? "error" };
  return { code: data?.length ? "entryRemoved" : "error" };
}

/**
 * The players the caller may pick, for the Add player search, as compact tuples
 * `[id, name, country ("" if none), isChild (0 or 1), ownerId ("" if none),
 * isAccount (0 or 1)]`, so the picker can filter while typing without asking
 * the server again. `pickable_players()` applies the ownership rule (account
 * players, own guests, guests entered in the caller's tournaments; admins see
 * all). `owners` holds the names of the other owners, `viewerId` the caller.
 * Read in parallel pages, because PostgREST returns at most 1000 rows per
 * request.
 */
export type PlayerName = [string, string, string, 0 | 1, string, 0 | 1];
export type PlayerNames = {
  names: PlayerName[];
  owners: Record<string, string>;
  viewerId: string;
  isAdmin: boolean;
};
export async function loadPlayerNames(): Promise<PlayerNames> {
  const supabase = await createClient();
  const PAGE = 1000;
  const viewer = await getViewer();
  const viewerId = viewer?.id ?? "";
  const first = await supabase
    .rpc("pickable_players")
    .order("id")
    .range(0, PAGE - 1);
  const pages = [first.data ?? []];
  if (pages[0].length === PAGE) {
    // More than one page: fetch the rest in parallel (count from a head query).
    const { count } = await supabase
      .from("players")
      .select("id", { count: "exact", head: true });
    const total = Math.ceil((count ?? 0) / PAGE);
    const rest = await Promise.all(
      Array.from({ length: Math.max(total - 1, 0) }, (_, i) =>
        supabase
          .rpc("pickable_players")
          .order("id")
          .range((i + 1) * PAGE, (i + 1) * PAGE + PAGE - 1),
      ),
    );
    for (const r of rest) pages.push(r.data ?? []);
  }
  const rows = pages.flat();
  const names = rows.map((p): PlayerName => [
    p.id,
    p.display_name,
    p.country ?? "",
    p.is_child ? 1 : 0,
    p.owner_id ?? "",
    p.is_account ? 1 : 0,
  ]);
  const ownerIds = [
    ...new Set(
      rows
        .map((p) => p.owner_id)
        .filter((o): o is string => !!o && o !== viewerId),
    ),
  ];
  const owners: Record<string, string> = {};
  if (ownerIds.length > 0) {
    const { data } = await supabase.rpc("guest_owner_names", {
      p_ids: ownerIds,
    });
    for (const o of data ?? [])
      if (o.display_name) owners[o.id] = o.display_name;
  }
  return { names, owners, viewerId, isAdmin: viewer?.isAdmin ?? false };
}

// ---------------------------------------------------------------------------
// Scorers
// ---------------------------------------------------------------------------

export type ScorerRow = { userId: string; name: string | null };
export type ScorerResult = { code: string; scorer?: ScorerRow };

const scorer = z.object({ tournamentId: uuid, userId: uuid });

export async function addScorerAction(input: {
  tournamentId: string;
  userId: string;
}): Promise<ScorerResult> {
  const parsed = scorer.safeParse(input);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("tournament_scorers").insert({
    tournament_id: parsed.data.tournamentId,
    user_id: parsed.data.userId,
  });
  return { code: resultFor(error) ?? "scorerAdded" };
}

/** For people without a player record yet: the exact email address. */
export async function addScorerByEmailAction(input: {
  tournamentId: string;
  email: string;
}): Promise<ScorerResult> {
  const parsed = z
    .object({ tournamentId: uuid, email: z.string().trim().email() })
    .safeParse(input);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { data: users } = await supabase.rpc("find_user_by_email", {
    p_email: parsed.data.email,
  });
  const user = users?.[0];
  if (!user) return { code: "user_not_found" };
  const result = await addScorerAction({
    tournamentId: parsed.data.tournamentId,
    userId: user.id,
  });
  return result.code === "scorerAdded"
    ? { ...result, scorer: { userId: user.id, name: user.display_name } }
    : result;
}

export async function removeScorerAction(input: {
  tournamentId: string;
  userId: string;
}): Promise<ScorerResult> {
  const parsed = scorer.safeParse(input);
  if (!parsed.success) return { code: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournament_scorers")
    .delete()
    .eq("tournament_id", parsed.data.tournamentId)
    .eq("user_id", parsed.data.userId)
    .select("user_id");
  if (error) return { code: resultFor(error) ?? "error" };
  return { code: data?.length ? "scorerRemoved" : "error" };
}

/** An account the Add scorer search can find. */
export type ScorerCandidate = {
  userId: string;
  playerId: string;
  name: string;
  country: string | null;
};

/**
 * Account holders with a player record, for the Add scorer search. RLS already
 * lets organisers and admins read these (the pick rule), so no email and no new
 * access. Read in pages: PostgREST returns at most 1000 rows per request.
 */
export async function loadScorerCandidates(): Promise<ScorerCandidate[]> {
  const supabase = await createClient();
  const PAGE = 1000;
  const found: ScorerCandidate[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("players")
      .select("id, user_id, display_name, country")
      .not("user_id", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const p of data)
      found.push({
        userId: p.user_id!,
        playerId: p.id,
        name: p.display_name,
        country: p.country,
      });
    if (data.length < PAGE) break;
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Corrections (M4). Only the owning organiser and admins may correct; the
// database refuses everyone else and anything outside a Live tournament.
// ---------------------------------------------------------------------------

const backToShots = (
  locale: string,
  id: string,
  entry: string,
  result: string,
) =>
  redirect({
    href: {
      pathname: `/organiser/${id}/shots`,
      query: entry ? { entry, result } : { result },
    },
    locale,
  });

export async function correctShot(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const entry = str(formData, "entry");
  const hit = str(formData, "hit") === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_shot", {
    p_shot: str(formData, "shot"),
    p_hit: hit,
  });
  return backToShots(locale, id, entry, resultFor(error) ?? "shotCorrected");
}

export async function voidShot(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const entry = str(formData, "entry");
  const supabase = await createClient();
  const { error } = await supabase
    .from("shots")
    .update({ voided_at: new Date().toISOString() })
    .eq("id", str(formData, "shot"));
  return backToShots(locale, id, entry, resultFor(error) ?? "shotVoided");
}

export async function addForfeit(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const entry = str(formData, "entry");
  const round = Number(str(formData, "round"));
  const supabase = await createClient();
  const { error } = await supabase.from("forfeits").insert({
    tournament_id: id,
    entry_id: entry,
    round_number: round,
  });
  return backToShots(locale, id, entry, resultFor(error) ?? "forfeitAdded");
}

export async function voidForfeit(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const entry = str(formData, "entry");
  const supabase = await createClient();
  const { error } = await supabase
    .from("forfeits")
    .update({ voided_at: new Date().toISOString() })
    .eq("id", str(formData, "forfeit"));
  return backToShots(locale, id, entry, resultFor(error) ?? "forfeitVoided");
}

// ---------------------------------------------------------------------------
// Entries: details shown with the player search (PRD 8.7)
// ---------------------------------------------------------------------------

export type PlayerDetail = {
  id: string;
  note: string | null;
  history: string[];
};

/** Private note and last tournaments of up to 20 players, to tell same-name guests apart. RLS decides what the caller may read. */
export async function playerDetails(ids: string[]): Promise<PlayerDetail[]> {
  const wanted = ids
    .filter((i) => z.string().uuid().safeParse(i).success)
    .slice(0, 20);
  if (wanted.length === 0) return [];
  const supabase = await createClient();
  const [{ data: notes }, { data: past }] = await Promise.all([
    supabase
      .from("player_private_notes")
      .select("player_id, note")
      .in("player_id", wanted),
    supabase
      .from("entries")
      .select("player_id, tournament_id")
      .in("player_id", wanted),
  ]);
  const { data: ts } = await supabase
    .from("tournaments")
    .select("id, name, event_date")
    .in("id", [...new Set((past ?? []).map((e) => e.tournament_id))])
    .order("event_date", { ascending: false });
  return wanted.map((id) => ({
    id,
    note: notes?.find((n) => n.player_id === id)?.note ?? null,
    history: (ts ?? [])
      .filter((x) =>
        (past ?? []).some(
          (e) => e.player_id === id && e.tournament_id === x.id,
        ),
      )
      .slice(0, 5)
      .map((x) => x.name),
  }));
}
