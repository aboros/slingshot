"use server";

import { hasLocale } from "next-intl";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { dbErrorCode } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function setRoles(formData: FormData) {
  const locale = formData.get("locale");
  if (!hasLocale(routing.locales, locale)) return;
  const userId = String(formData.get("userId") ?? "");
  const q = String(formData.get("q") ?? "");
  const page = String(formData.get("page") ?? "0");

  const supabase = await createClient();
  // The database allows this only for admins (RLS + column grant) and refuses
  // removing your own admin role.
  const { data, error } = await supabase
    .from("profiles")
    .update({
      is_admin: formData.get("isAdmin") === "on",
      is_organiser: formData.get("isOrganiser") === "on",
    })
    .eq("id", userId)
    .select("id");

  const result = error
    ? dbErrorCode(error.message) === "own_admin_role"
      ? "ownAdmin"
      : "error"
    : data?.length
      ? "saved"
      : "error";
  redirect({
    href: { pathname: "/admin/users", query: { q, page, result } },
    locale,
  });
}
