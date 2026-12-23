import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { loadLiveData } from "@/lib/leaderboard-data";
import { getTournamentHead } from "@/lib/public-head";
import { loadBoardConfig } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { Statistics } from "./statistics";

export default async function StatisticsPage({
  params,
}: PageProps<"/[locale]/tournaments/[id]/statistics">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  // Public and read-only. Existence and Draft are checked in layout.tsx.
  const tournament = await getTournamentHead(id);
  if (!tournament || tournament.status === "draft") notFound();

  const config = await loadBoardConfig(supabase, id, "", (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const initial = await loadLiveData(supabase, id);

  return (
    <Statistics
      tournament={{ id, name: tournament.name, status: tournament.status }}
      config={config}
      initial={initial}
    />
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tournaments/[id]/statistics">): Promise<Metadata> {
  const { id } = await params;
  const tournament = await getTournamentHead(id);
  const t = await getTranslations("Statistics");
  return {
    title: tournament ? `${tournament.name} · ${t("title")}` : t("title"),
  };
}
