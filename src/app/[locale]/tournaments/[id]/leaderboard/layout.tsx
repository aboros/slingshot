import { notFound } from "next/navigation";
import { getTournamentHead } from "@/lib/public-head";

// Draft tournaments are not public here (RLS only shows them to managers).
export default async function Layout({
  children,
  params,
}: LayoutProps<"/[locale]/tournaments/[id]/leaderboard">) {
  const { id } = await params;
  const tn = await getTournamentHead(id);
  if (!tn || tn.status === "draft") notFound();
  return children;
}
