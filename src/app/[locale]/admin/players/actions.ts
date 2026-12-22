"use server";

import { hasLocale } from "next-intl";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { dbErrorCode } from "@/lib/auth";
import { isCountryCode } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";

const fields = z.object({
  displayName: z.string().trim().min(1).max(100),
  country: z.string().refine((v) => v === "" || isCountryCode(v)),
  note: z.string().trim().max(1000),
});

function localeOf(formData: FormData) {
  const v = formData.get("locale");
  return hasLocale(routing.locales, v) ? v : routing.defaultLocale;
}

const back = (locale: string, id: string | null, result: string) =>
  redirect({
    href: id
      ? { pathname: `/admin/players/${id}`, query: { result } }
      : { pathname: "/admin/players", query: { result } },
    locale,
  });

async function saveNote(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
  note: string,
) {
  return note
    ? supabase
        .from("player_private_notes")
        .upsert({ player_id: playerId, note })
    : supabase.from("player_private_notes").delete().eq("player_id", playerId);
}

export async function createPlayer(formData: FormData) {
  const locale = localeOf(formData);
  const parsed = fields.safeParse({
    displayName: formData.get("displayName") ?? "",
    country: formData.get("country") ?? "",
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return back(locale, null, "invalid");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .insert({
      display_name: parsed.data.displayName,
      country: parsed.data.country || null,
    })
    .select("id")
    .single();
  if (error || !data) return back(locale, null, "error");
  if (parsed.data.note) await saveNote(supabase, data.id, parsed.data.note);
  return back(locale, data.id, "created");
}

export async function updatePlayer(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  const parsed = fields.safeParse({
    displayName: formData.get("displayName") ?? "",
    country: formData.get("country") ?? "",
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return back(locale, id, "invalid");
  const supabase = await createClient();
  const { error } = await supabase
    .from("players")
    .update({
      display_name: parsed.data.displayName,
      country: parsed.data.country || null,
    })
    .eq("id", id);
  if (error) return back(locale, id, "error");
  const note = await saveNote(supabase, id, parsed.data.note);
  return back(locale, id, note.error ? "error" : "saved");
}

export async function clearChild(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase
    .from("players")
    .update({ is_child: false })
    .eq("id", id);
  return back(locale, id, error ? "error" : "childCleared");
}

export async function linkPlayer(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const supabase = await createClient();
  const { data: users } = await supabase.rpc("admin_list_users", {
    p_search: email,
    p_limit: 50,
    p_offset: 0,
  });
  const user = (users ?? []).find((u) => u.email.toLowerCase() === email);
  if (!user) return back(locale, id, "user_not_found");
  const { error } = await supabase.rpc("admin_link_player", {
    p_player: id,
    p_user: user.id,
  });
  if (!error) return back(locale, id, "linked");
  const code = dbErrorCode(error.message) ?? "error";
  if (code === "user_already_linked") {
    // Offer the merge: show the player the user already has (issue #14).
    const { data: existing } = await supabase
      .from("players")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (existing)
      return redirect({
        href: {
          pathname: `/admin/players/${id}`,
          query: { result: code, existing: existing.id },
        },
        locale,
      });
  }
  return back(locale, id, code);
}

export async function mergePlayer(formData: FormData) {
  const locale = localeOf(formData);
  const source = String(formData.get("id") ?? "");
  const target = String(formData.get("target") ?? "");
  if (formData.get("confirm") !== "on")
    return back(locale, source, "confirmNeeded");
  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_players", {
    p_source: source,
    p_target: target,
  });
  if (error) return back(locale, source, dbErrorCode(error.message) ?? "error");
  return back(locale, target, "merged");
}

export async function transferOwner(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  const owner = String(formData.get("owner") ?? "");
  if (formData.get("confirm") !== "on")
    return back(locale, id, "confirmNeeded");
  const supabase = await createClient();
  const { error } = await supabase.rpc("transfer_guest_owner", {
    p_player: id,
    p_new_owner: owner,
  });
  return back(
    locale,
    id,
    error ? (dbErrorCode(error.message) ?? "error") : "transferred",
  );
}
