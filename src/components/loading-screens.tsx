import { useTranslations } from "next-intl";
import {
  LoadingRegion,
  Skeleton,
  SkeletonCard,
  SkeletonRow,
} from "@/components/ds";

// Route loading screens (`loading.tsx`) built from the Skeleton pieces. Each is
// one `LoadingRegion` (announced once). Only the Paper screens for the
// tournaments list, tournament detail, leaderboard, scoring board and
// organiser form exist; the rest reuse these shapes (see CLAUDE.md, UI-6).

function Title({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div className="flex flex-col gap-2 pt-1 pb-3">
      <Skeleton width={180} height={28} />
      {subtitle && <Skeleton width={120} height={14} />}
    </div>
  );
}

function Region({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Common");
  return (
    <LoadingRegion label={t("loading")} className="flex flex-col">
      {children}
    </LoadingRegion>
  );
}

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => (
    <SkeletonRow key={i} className="-mx-4" />
  ));

/** Lists: tournaments, scoring tournaments, admin lists, WSA, leaderboard. */
export function ListLoading({ rowCount = 6 }: { rowCount?: number }) {
  return (
    <Region>
      <Title />
      <div className="mb-2 flex gap-2">
        <Skeleton width={72} height={40} className="rounded-pill" />
        <Skeleton width={72} height={40} className="rounded-pill" />
        <Skeleton width={72} height={40} className="rounded-pill" />
      </div>
      {rows(rowCount)}
    </Region>
  );
}

/** Tournament detail and shooter page: header, action, cards. */
export function DetailLoading() {
  return (
    <Region>
      <Title />
      <Skeleton shape="block" grow height={56} className="mb-4" />
      <div className="flex flex-col gap-3">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </Region>
  );
}

/** Forms: organiser screens, profile, admin detail. */
export function FormLoading({ fields = 4 }: { fields?: number }) {
  return (
    <Region>
      <Title />
      <div className="flex flex-col gap-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton width={96} height={14} />
            <Skeleton shape="block" grow height={48} />
          </div>
        ))}
        <Skeleton shape="block" grow height={56} />
      </div>
    </Region>
  );
}

/** Scoring board: shooter header, slot tiles, Hit and Miss. */
export function BoardLoading() {
  return (
    <Region>
      <Title />
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} shape="block" grow height={56} />
        ))}
      </div>
      <div className="flex gap-3">
        <Skeleton shape="block" grow height={88} />
        <Skeleton shape="block" grow height={88} />
      </div>
    </Region>
  );
}

/** Statistics: header, tabs, view chips and table rows. */
export function StatisticsLoading() {
  return (
    <Region>
      <Title />
      <Skeleton shape="block" grow height={48} className="mb-3" />
      <div className="mb-3 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} width={72} height={48} className="rounded-pill" />
        ))}
      </div>
      {Array.from({ length: 7 }, (_, i) => (
        <div
          key={i}
          className="-mx-4 flex h-15 items-center gap-4 border-b px-4"
        >
          <Skeleton width={20} height={16} />
          <Skeleton width={84} height={16} />
          <Skeleton shape="block" width={34} height={32} />
          <Skeleton shape="block" width={34} height={32} />
          <Skeleton shape="block" width={34} height={32} />
          <Skeleton shape="block" width={48} height={24} />
        </div>
      ))}
    </Region>
  );
}
