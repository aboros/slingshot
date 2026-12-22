import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";

/** My guests: organisers and admins only (UI convenience; the database decides). */
export default async function GuestsLayout({
  children,
  params,
}: LayoutProps<"/[locale]/guests">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  if (!viewer.isOrganiser && !viewer.isAdmin) redirect({ href: "/", locale });
  return children;
}
