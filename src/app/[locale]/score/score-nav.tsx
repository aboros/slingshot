import { getTranslations } from "next-intl/server";
import { BottomNav, NavItem } from "@/components/ds";

/** Bottom tab bar of the scoring screens. Corrections are for managers only (the database enforces it too). */
export async function ScoreNav({
  tournamentId,
  active,
  manager,
}: {
  tournamentId: string;
  active: "scoring" | "shootoff" | "corrections";
  manager: boolean;
}) {
  const t = await getTranslations("Score");
  return (
    <BottomNav
      label={t("navLabel")}
      className="sticky bottom-0 -mx-4 -mb-4 mt-auto"
    >
      <NavItem href={`/score/${tournamentId}`} active={active === "scoring"}>
        {t("navScoring")}
      </NavItem>
      <NavItem
        href={`/score/${tournamentId}/shootoff`}
        active={active === "shootoff"}
      >
        {t("shootoffTitle")}
      </NavItem>
      {manager && (
        <NavItem
          href={`/organiser/${tournamentId}/shots`}
          active={active === "corrections"}
        >
          {t("correctionsLink")}
        </NavItem>
      )}
      <NavItem href={`/tournaments/${tournamentId}/leaderboard`}>
        {t("navBoard")}
      </NavItem>
    </BottomNav>
  );
}
