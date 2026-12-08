import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireViewer } from "@/lib/auth";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "./profile-form";

export default async function ProfilePage({
  params,
}: PageProps<"/[locale]/profile">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const t = await getTranslations("Profile");

  const supabase = await createClient();
  const { data: p } = await supabase
    .from("profiles")
    .select(
      "display_name, country, bio, links, photo_path, show_photo, show_bio, show_links",
    )
    .eq("id", viewer.id)
    .single();

  const photoPath = p?.photo_path ?? null;
  const photoUrl = photoPath
    ? supabase.storage.from("avatars").getPublicUrl(photoPath).data.publicUrl
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ProfileForm
          countries={countryOptions(locale)}
          photoUrl={photoUrl}
          values={{
            userId: viewer.id,
            displayName: p?.display_name ?? "",
            country: p?.country ?? "",
            bio: p?.bio ?? "",
            links: p?.links ?? [],
            photoPath,
            showPhoto: p?.show_photo ?? false,
            showBio: p?.show_bio ?? false,
            showLinks: p?.show_links ?? false,
          }}
        />
      </CardContent>
    </Card>
  );
}
