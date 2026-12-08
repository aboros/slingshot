"use server";

import { hasLocale } from "next-intl";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; error: "invalidEmail" | "error" };

const emailSchema = z.email();

// Server actions cannot read the locale from the URL, so the forms send it
// as a hidden field. It is validated against the supported locales.
function localeFrom(formData: FormData) {
  const value = formData.get("locale");
  return hasLocale(routing.locales, value) ? value : routing.defaultLocale;
}

export async function sendMagicLink(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "error", error: "invalidEmail" };

  const locale = localeFrom(formData);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: {
      // Where the user lands after the email link is verified. The email
      // template passes this to /auth/confirm as `next`.
      emailRedirectTo: `${publicEnv.NEXT_PUBLIC_SITE_URL}/${locale}`,
    },
  });
  if (error) return { status: "error", error: "error" };
  return { status: "sent", email: parsed.data };
}

export async function signOut(formData: FormData) {
  const locale = localeFrom(formData);
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect({ href: "/", locale });
}
