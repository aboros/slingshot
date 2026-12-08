import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { loadLiveData } from "@/lib/leaderboard-data";
import { loadBoardConfig } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { Leaderboard } from "./leaderboard";

export default async function LeaderboardPage({
  params,
}: PageProps<"/[locale]/tournaments/[id]/leaderboard">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  // Public and read-only: RLS hides Draft tournaments from everyone but their managers.
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, name, status")
    .eq("id", id)
    .maybeSingle();
  if (!tournament || tournament.status === "draft") notFound();

  const config = await loadBoardConfig(supabase, id, "", (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const initial = await loadLiveData(supabase, id);

  return (
    <Leaderboard
      tournament={{ id, name: tournament.name, status: tournament.status }}
      config={config}
      initial={initial}
      locale={locale}
    />
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tournaments/[id]/leaderboard">): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  return { title: data?.name };
}
