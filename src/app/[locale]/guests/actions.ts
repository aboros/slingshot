"use server";

import { hasLocale } from "next-intl";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { dbErrorCode } from "@/lib/auth";
import { isCountryCode } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";

const fields = z.object({
  id: z.uuid(),
  displayName: z.string().trim().min(1).max(100),
  country: z.string().refine((v) => v === "" || isCountryCode(v)),
});

function localeOf(formData: FormData) {
  const v = formData.get("locale");
  return hasLocale(routing.locales, v) ? v : routing.defaultLocale;
}

const back = (locale: string, id: string, result: string) =>
  redirect({
    href: { pathname: `/guests/${id}`, query: { result } },
    locale,
  });

/** Owner or admin: rename a guest or change its country. RLS decides who may. */
export async function saveGuest(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  const parsed = fields.safeParse({
    id,
    displayName: formData.get("displayName") ?? "",
    country: formData.get("country") ?? "",
  });
  if (!parsed.success) return back(locale, id, "invalid");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .update({
      display_name: parsed.data.displayName,
      country: parsed.data.country || null,
    })
    .eq("id", id)
    .select("id");
  if (error) return back(locale, id, "error");
  // RLS filters out guests the caller does not own: no row changed.
  return back(locale, id, data?.length ? "saved" : "forbidden");
}

/** Owner or admin: remove a guest that has no entries. */
export async function removeGuest(formData: FormData) {
  const locale = localeOf(formData);
  const id = String(formData.get("id") ?? "");
  if (formData.get("confirm") !== "on")
    return back(locale, id, "confirmNeeded");
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_guest", { p_player: id });
  if (error) return back(locale, id, dbErrorCode(error.message) ?? "error");
  return redirect({
    href: { pathname: "/guests", query: { result: "removed" } },
    locale,
  });
}
