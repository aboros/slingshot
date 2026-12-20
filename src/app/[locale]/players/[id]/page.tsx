import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  LoadingRegion,
  ProfileHeader,
  Skeleton,
  SkeletonRow,
} from "@/components/ds";
import { Suspense } from "react";
import { History } from "./history";
import { getPublicPlayer } from "@/lib/public-head";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/players/[id]">): Promise<Metadata> {
  const { id } = await params;
  const player = await getPublicPlayer(id);
  return { title: player?.display_name ?? undefined };
}

export default async function PlayerPage({
  params,
}: PageProps<"/[locale]/players/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const tl = await getTranslations("Common");
  const player = await getPublicPlayer(id);
  if (!player) notFound();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("public_profiles")
    .select("photo_path, bio, links")
    .eq("player_id", id)
    .maybeSingle();
  const photoUrl = profile?.photo_path
    ? supabase.storage.from("avatars").getPublicUrl(profile.photo_path).data
        .publicUrl
    : null;

  const countries = new Intl.DisplayNames([locale], { type: "region" });

  const initials = (player.display_name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className="flex flex-col gap-4">
      <ProfileHeader
        className="-mx-4"
        initials={initials}
        photoUrl={photoUrl}
        name={player.display_name}
        meta={
          player.country
            ? (countries.of(player.country) ?? player.country)
            : undefined
        }
      />
      {profile?.bio && (
        <p className="text-body whitespace-pre-line">{profile.bio}</p>
      )}
      {profile && (profile.links ?? []).length > 0 && (
        <ul className="flex flex-col text-body">
          {(profile.links ?? []).map((l) => (
            <li key={l} className="flex min-h-touch items-center">
              <a
                href={l}
                rel="noopener noreferrer nofollow"
                className="break-all text-brand underline"
              >
                {l}
              </a>
            </li>
          ))}
        </ul>
      )}
      <Suspense
        fallback={
          <LoadingRegion label={tl("loading")} className="flex flex-col gap-3">
            <div className="flex gap-3">
              <Skeleton shape="block" grow height={72} />
              <Skeleton shape="block" grow height={72} />
            </div>
            <div className="-mx-4">
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          </LoadingRegion>
        }
      >
        <History playerId={id} locale={locale} />
      </Suspense>
    </div>
  );
}
