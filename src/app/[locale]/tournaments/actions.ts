"use server";

import { redirect } from "@/i18n/navigation";
import { localeOf, resultFor, str } from "@/lib/action-utils";
import { createClient } from "@/lib/supabase/server";

const back = (locale: string, id: string, result: string) =>
  redirect({
    href: { pathname: `/tournaments/${id}`, query: { result } },
    locale,
  });

// Self sign-up and withdrawal: the database allows these only for the user's
// own adult player, in an Open tournament, never Kids (RLS + triggers).
export async function signUp(formData: FormData) {
  const locale = localeOf(formData);
  const tournament = str(formData, "tournamentId");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return back(locale, tournament, "signInNeeded");
  const { data: player } = await supabase
    .from("players")
    .select("id")
    .eq("user_id", uid)
    .maybeSingle();
  if (!player) return back(locale, tournament, "profileNeeded");
  const { error } = await supabase.from("entries").insert({
    tournament_id: tournament,
    category_id: str(formData, "categoryId"),
    player_id: player.id,
  });
  return back(locale, tournament, resultFor(error) ?? "signedUp");
}

export async function withdraw(formData: FormData) {
  const locale = localeOf(formData);
  const tournament = str(formData, "tournamentId");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entries")
    .delete()
    .eq("id", str(formData, "entryId"))
    .select("id");
  return back(
    locale,
    tournament,
    error
      ? (resultFor(error) ?? "error")
      : data?.length
        ? "withdrawn"
        : "error",
  );
}
