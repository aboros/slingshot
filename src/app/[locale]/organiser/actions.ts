"use server";

import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { localeOf, resultFor, str } from "@/lib/action-utils";
import { ALL_TARGETS } from "@/lib/targets";
import { createClient } from "@/lib/supabase/server";
import { isCountryCode } from "@/lib/countries";

const go = (locale: string, path: string, result: string | null) =>
  redirect({
    href: result ? { pathname: path, query: { result } } : path,
    locale,
  });

/**
 * Back to the entries screen. `cat` (the category the user was working in)
 * keeps its accordion open; `add` keeps the Add user / Add guest sheet open so
 * several players can be added in a row. Both come from hidden form fields.
 */
const goEntries = (
  locale: string,
  id: string,
  formData: FormData,
  result: string | null,
) => {
  const cat = z.string().uuid().safeParse(str(formData, "cat"));
  const add = z.enum(["user", "guest"]).safeParse(str(formData, "add"));
  const query: Record<string, string> = {};
  if (cat.success) {
    query.cat = cat.data;
    if (add.success) query.add = add.data;
  }
  if (result) query.result = result;
  return redirect({
    href: { pathname: `/organiser/${id}/entries`, query },
    locale,
  });
};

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
  if (!parsed.success) return go(locale, `/organiser/${id}`, "invalid");
  const supabase = await createClient();
  const { error } = await supabase
    .from("tournaments")
    .update({
      name: parsed.data.name,
      event_date: parsed.data.date,
      venue: parsed.data.venue || null,
    })
    .eq("id", id);
  return go(locale, `/organiser/${id}`, resultFor(error) ?? "saved");
}

export async function deleteTournament(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  if (formData.get("confirm") !== "on")
    return go(locale, `/organiser/${id}`, "confirmNeeded");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data?.length)
    return go(locale, `/organiser/${id}`, resultFor(error) ?? "error");
  return go(locale, "/organiser", "deleted");
}

export async function duplicateTournament(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const parsed = readDetails(formData);
  if (!parsed.success) return go(locale, `/organiser/${id}`, "invalid");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("duplicate_tournament", {
    p_source: id,
    p_name: parsed.data.name,
    p_date: parsed.data.date,
  });
  if (error || !data) return go(locale, `/organiser/${id}`, resultFor(error));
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
  return error
    ? { status: "error", error: resultFor(error) ?? "error" }
    : { status: "saved" };
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

export async function addEntry(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const supabase = await createClient();
  const { error } = await supabase.from("entries").insert({
    tournament_id: id,
    category_id: str(formData, "categoryId"),
    player_id: str(formData, "playerId"),
  });
  return goEntries(locale, id, formData, resultFor(error) ?? "entryAdded");
}

const guest = z.object({
  displayName: z.string().trim().min(1).max(100),
  country: z.string().refine((v) => v === "" || isCountryCode(v)),
  note: z.string().trim().max(1000),
});

export async function addGuestEntry(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const parsed = guest.safeParse({
    displayName: str(formData, "displayName"),
    country: str(formData, "country"),
    note: str(formData, "note"),
  });
  if (!parsed.success) return goEntries(locale, id, formData, "invalid");
  const supabase = await createClient();
  const { data: player, error } = await supabase
    .from("players")
    .insert({
      display_name: parsed.data.displayName,
      country: parsed.data.country || null,
    })
    .select("id")
    .single();
  if (error || !player)
    return goEntries(locale, id, formData, resultFor(error));
  if (parsed.data.note)
    await supabase
      .from("player_private_notes")
      .upsert({ player_id: player.id, note: parsed.data.note });
  const { error: entryError } = await supabase.from("entries").insert({
    tournament_id: id,
    category_id: str(formData, "categoryId"),
    player_id: player.id,
  });
  return goEntries(locale, id, formData, resultFor(entryError) ?? "guestAdded");
}

export async function removeEntry(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entries")
    .delete()
    .eq("id", str(formData, "entryId"))
    .select("id");
  return goEntries(
    locale,
    id,
    formData,
    error ? resultFor(error) : data?.length ? "entryRemoved" : "error",
  );
}

// ---------------------------------------------------------------------------
// Scorers
// ---------------------------------------------------------------------------

export async function addScorer(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const path = `/organiser/${id}/scorers`;
  const supabase = await createClient();
  const { data: users } = await supabase.rpc("find_user_by_email", {
    p_email: str(formData, "email"),
  });
  const user = users?.[0];
  if (!user) return go(locale, path, "user_not_found");
  const { error } = await supabase
    .from("tournament_scorers")
    .insert({ tournament_id: id, user_id: user.id });
  return go(locale, path, resultFor(error) ?? "scorerAdded");
}

export async function removeScorer(formData: FormData) {
  const locale = localeOf(formData);
  const id = str(formData, "id");
  const supabase = await createClient();
  const { error } = await supabase
    .from("tournament_scorers")
    .delete()
    .eq("tournament_id", id)
    .eq("user_id", str(formData, "userId"));
  return go(
    locale,
    `/organiser/${id}/scorers`,
    resultFor(error) ?? "scorerRemoved",
  );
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
