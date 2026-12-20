import { notFound } from "next/navigation";
import { getPublicPlayer } from "@/lib/public-head";

export default async function PlayerLayout({
  children,
  params,
}: LayoutProps<"/[locale]/players/[id]">) {
  const { id } = await params;
  if (!(await getPublicPlayer(id))) notFound();
  return children;
}
