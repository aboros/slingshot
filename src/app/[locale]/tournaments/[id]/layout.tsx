import { notFound } from "next/navigation";
import { getTournamentHead } from "@/lib/public-head";

// The existence check lives here, above any loading.tsx, so an unknown id is a
// real 404 and not a streamed 200.
export default async function TournamentLayout({
  children,
  params,
}: LayoutProps<"/[locale]/tournaments/[id]">) {
  const { id } = await params;
  if (!(await getTournamentHead(id))) notFound();
  return children;
}
