"use server";

import { revalidatePath } from "next/cache";
import { hasLocale } from "next-intl";
import { z } from "zod";
import { routing } from "@/i18n/routing";
import { isCountryCode } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";

export type ProfileState =
  | { status: "idle" }
  | { status: "saved" }
  | {
      status: "error";
      error:
        | "invalidName"
        | "invalidCountry"
        | "invalidBio"
        | "invalidLinks"
        | "invalidPhoto"
        | "error";
    };

const schema = z.object({
  displayName: z.string().trim().min(1).max(100),
  country: z.string().refine((v) => v === "" || isCountryCode(v)),
  bio: z.string().max(500),
  links: z
    .array(
      z
        .string()
        .max(300)
        .regex(/^https:\/\/\S+$/),
    )
    .max(5),
});

export async function saveProfile(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const locale = formData.get("locale");
  if (!hasLocale(routing.locales, locale))
    return { status: "error", error: "error" };

  const raw = {
    displayName: String(formData.get("displayName") ?? ""),
    country: String(formData.get("country") ?? ""),
    bio: String(formData.get("bio") ?? "").trim(),
    links: String(formData.get("links") ?? "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0];
    return {
      status: "error",
      error:
        field === "displayName"
          ? "invalidName"
          : field === "country"
            ? "invalidCountry"
            : field === "bio"
              ? "invalidBio"
              : "invalidLinks",
    };
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return { status: "error", error: "error" };

  // The photo was uploaded by the browser into the user's own folder; the
  // database function refuses any other path.
  const photo = String(formData.get("photoPath") ?? "");
  if (photo && !photo.startsWith(`${uid}/`))
    return { status: "error", error: "invalidPhoto" };

  const { data: before } = await supabase
    .from("profiles")
    .select("photo_path")
    .eq("id", uid)
    .maybeSingle();

  const { error } = await supabase.rpc("save_profile", {
    p_display_name: parsed.data.displayName,
    p_country: parsed.data.country,
    p_bio: parsed.data.bio,
    p_links: parsed.data.links,
    p_photo_path: photo,
    p_show_photo: formData.get("showPhoto") === "on",
    p_show_bio: formData.get("showBio") === "on",
    p_show_links: formData.get("showLinks") === "on",
  });
  if (error) return { status: "error", error: "error" };
  // Best effort: remove the photo this one replaced (own folder, allowed by policy).
  if (before?.photo_path && before.photo_path !== (photo || null)) {
    await supabase.storage.from("avatars").remove([before.photo_path]);
  }
  // Re-render the page in this same response so the form's defaultValues are
  // the saved data when React resets the form after the action.
  revalidatePath("/", "layout");
  return { status: "saved" };
}
