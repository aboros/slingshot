import { setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({
  children,
  params,
}: LayoutProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin(locale);
  return children;
}
