"use server";

import { hasLocale } from "next-intl";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { dbErrorCode } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function setRoles(formData: FormData) {
  const locale = formData.get("locale");
  if (!hasLocale(routing.locales, locale)) return;
  const q = String(formData.get("q") ?? "");
  const page = String(formData.get("page") ?? "0");

  const supabase = await createClient();
  // One form saves every user on the page; only users whose flags differ from
  // the values the page was rendered with are written. The database allows
  // this only for admins (RLS + column grant) and refuses removing your own
  // admin role.
  let result = "saved";
  for (const raw of formData.getAll("orig")) {
    const [userId, a, o] = String(raw).split("|");
    const isAdmin = formData.get(`admin:${userId}`) === "on";
    const isOrganiser = formData.get(`org:${userId}`) === "on";
    if (isAdmin === (a === "1") && isOrganiser === (o === "1")) continue;
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_admin: isAdmin, is_organiser: isOrganiser })
      .eq("id", userId)
      .select("id");
    if (error) {
      result =
        dbErrorCode(error.message) === "own_admin_role" ? "ownAdmin" : "error";
      break;
    }
    if (!data?.length) {
      result = "error";
      break;
    }
  }
  redirect({
    href: { pathname: "/admin/users", query: { q, page, result } },
    locale,
  });
}
