import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, ResultFlash } from "@/components/ds";
import { GuestsList, type GuestRow } from "./guests-list";

/**
 * The guests the signed-in organiser owns (decision 5: children included).
 * Admins see every guest, with its owner (issue #51).
 */
export default async function GuestsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/guests">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Guests");
  const sp = await searchParams;
  const viewer = await requireViewer(locale);
  const supabase = await createClient();

  // PostgREST returns at most 1000 rows a request: read in pages.
  const owned: {
    id: string;
    display_name: string;
    country: string | null;
    is_child: boolean;
    owner_id: string | null;
  }[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase
      .from("players")
      .select("id, display_name, country, is_child, owner_id");
    q = viewer.isAdmin ? q.is("user_id", null) : q.eq("owner_id", viewer.id);
    const { data } = await q
      .order("display_name")
      .order("id")
      .range(from, from + 999);
    owned.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }

  const counts = new Map<string, number>();
  for (let i = 0; i < owned.length; i += 200) {
    const { data } = await supabase.rpc("guest_entry_counts", {
      p_ids: owned.slice(i, i + 200).map((p) => p.id),
    });
    for (const c of data ?? []) counts.set(c.player_id, Number(c.tournaments));
  }

  const ownerNames = new Map<string, string>();
  if (viewer.isAdmin) {
    const { data } = await supabase.rpc("list_staff");
    for (const o of data ?? []) ownerNames.set(o.id, o.display_name ?? o.email);
  }

  const names = new Intl.DisplayNames([locale], { type: "region" });
  const rows: GuestRow[] = owned.map((p) => ({
    id: p.id,
    name: p.display_name,
    country: p.country,
    countryName: p.country ? (names.of(p.country) ?? p.country) : null,
    isChild: p.is_child,
    tournaments: counts.get(p.id) ?? 0,
    mine: p.owner_id === viewer.id,
    ownerName: p.owner_id ? (ownerNames.get(p.owner_id) ?? null) : null,
  }));
  const result = typeof sp.result === "string" ? sp.result : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="px-0"
        title={viewer.isAdmin ? t("titleAll") : t("title")}
        subtitle={
          viewer.isAdmin
            ? t("subtitleAll", { n: rows.length })
            : t("subtitle", { n: rows.length })
        }
      />
      {result === "removed" && (
        <ResultFlash tone="success" message={t("results.removed")} />
      )}
      <GuestsList rows={rows} isAdmin={viewer.isAdmin} />
    </div>
  );
}
