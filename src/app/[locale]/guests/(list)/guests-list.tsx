"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Chip, LinkCard, SearchField } from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { matchesPrepared, normalizeName, queryWords } from "@/lib/name-search";

export type GuestRow = {
  id: string;
  name: string;
  country: string | null;
  countryName: string | null;
  isChild: boolean;
  tournaments: number;
  /** The viewer owns this guest. */
  mine: boolean;
  /** Owner's name (admins only; null when unknown or none). */
  ownerName: string | null;
};

/**
 * My guests: search (the same name rule as everywhere, in the browser) and an
 * All / Not entered yet filter. A guest with no entries can be removed.
 */
export function GuestsList({
  rows,
  isAdmin = false,
}: {
  rows: GuestRow[];
  isAdmin?: boolean;
}) {
  const t = useTranslations("Guests");
  const [query, setQuery] = useState("");
  const [notEntered, setNotEntered] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  const prepared = useMemo(
    () => rows.map((r) => ({ row: r, key: normalizeName(r.name) })),
    [rows],
  );
  const words = queryWords(query);
  const shown = prepared
    .filter((p) => !mineOnly || p.row.mine)
    .filter((p) => !notEntered || p.row.tournaments === 0)
    .filter((p) => words.length === 0 || matchesPrepared(words, p.key))
    .map((p) => p.row);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed p-8 text-center">
        <h2 className="text-lead font-bold">{t("emptyTitle")}</h2>
        <p className="text-body text-muted-foreground">{t("emptyBody")}</p>
        <Link href="/organiser" className={buttonVariants({ size: "primary" })}>
          {t("emptyAction")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SearchField
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={isAdmin ? t("searchAll") : t("search")}
        aria-label={isAdmin ? t("searchAll") : t("search")}
        autoComplete="off"
      />
      <div className="flex flex-wrap gap-2">
        <Chip selected={!notEntered} onClick={() => setNotEntered(false)}>
          {t("filterAll")}
        </Chip>
        <Chip selected={notEntered} onClick={() => setNotEntered(true)}>
          {t("filterNotEntered")}
        </Chip>
        {isAdmin && (
          <Chip selected={mineOnly} onClick={() => setMineOnly((v) => !v)}>
            {t("filterMine")}
          </Chip>
        )}
      </div>
      {shown.length === 0 ? (
        <p role="status" className="text-body text-muted-foreground">
          {t("none")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((g) => (
            <li key={g.id}>
              <LinkCard href={`/guests/${g.id}`}>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-body font-semibold">
                    {g.name}
                  </span>
                  {g.isChild && <Badge tone="draft">{t("child")}</Badge>}
                  {g.tournaments === 0 && (
                    <Badge tone="open">{t("canRemove")}</Badge>
                  )}
                </span>
                <span className="text-label text-muted-foreground">
                  {[
                    g.countryName,
                    isAdmin
                      ? g.mine
                        ? t("ownerYou")
                        : g.ownerName
                          ? t("ownerBy", { name: g.ownerName })
                          : t("ownerNoneShort")
                      : null,
                    g.tournaments === 0
                      ? t("notEntered")
                      : t("tournamentsN", { n: g.tournaments }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </LinkCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
