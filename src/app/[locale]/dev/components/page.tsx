import { notFound } from "next/navigation";
import { StatusDemo } from "./status-demo";
import { setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Accordion,
  ActionBar,
  AppBar,
  Badge,
  BackLink,
  BottomNav,
  CheckRow,
  Chip,
  DisplayRow,
  EntryRow,
  PlayerResultRow,
  Field,
  fieldControlClass,
  HeroCard,
  ListRow,
  CardLink,
  ClickableCard,
  NavItem,
  PageHeader,
  ProfileHeader,
  RadioCard,
  ScoreButton,
  ScoreSummary,
  SearchField,
  ShooterRow,
  SlotTile,
  StatTile,
  Stepper,
  TitleBlock,
  Toggle,
  Notice,
  LoadingRegion,
  ProgressBar,
  Skeleton,
  SkeletonCard,
  SkeletonRow,
  Spinner,
  SubmitButton,
} from "@/components/ds";
import { SideMenuPreview } from "./side-menu-preview";

// Developer-only page: it shows every shared component in light and dark so
// they can be checked next to the Paper file. It is not part of the product,
// so its sample text is not translated. It is hidden (404) unless the app runs
// in development or COMPONENT_PREVIEW=1 is set (the e2e build sets it).
export const dynamic = "force-dynamic";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 py-4">
      <h2 className="px-4 text-lead font-bold">{title}</h2>
      <div className="flex flex-col gap-3 px-4">{children}</div>
    </section>
  );
}

const BUTTON_VARIANTS = [
  "default",
  "outline",
  "destructive",
  "danger-outline",
] as const;
const BUTTON_STATES = [
  "default",
  "hover",
  "pressed",
  "focus",
  "disabled",
] as const;

// Real hover/active/focus cannot be forced from outside, so the Button reads
// `data-force` as well as the pseudo-classes. Only this page sets it.
function ButtonStates() {
  return (
    <Section title="Button states">
      {BUTTON_VARIANTS.map((variant) => (
        <div key={variant} className="flex flex-col gap-2 py-2">
          <p className="text-label text-muted-foreground">{variant}</p>
          {BUTTON_STATES.map((state) => (
            <Button
              key={state}
              size="touch"
              variant={variant}
              data-force={state === "default" ? undefined : state}
              disabled={state === "disabled" ? true : undefined}
              data-testid={`btn-${variant}-${state}`}
            >
              {state}
            </Button>
          ))}
        </div>
      ))}
    </Section>
  );
}

function LoadingStates() {
  return (
    <Section title="Loading">
      {BUTTON_VARIANTS.map((variant) => (
        <Button
          key={variant}
          size="touch"
          variant={variant}
          loading
          data-testid={`btn-${variant}-loading`}
        >
          Loading {variant}
        </Button>
      ))}
      <form action="">
        <SubmitButton size="touch" className="w-full">
          Submit button
        </SubmitButton>
      </form>
      <div className="flex items-center gap-4">
        <Spinner size={16} />
        <Spinner size={24} />
        <Spinner size={40} label="Loading" />
      </div>
      <ProgressBar value={40} label="Progress 40%" />
      <ProgressBar value={80} label="Progress 80%" />
      <ProgressBar label="Progress, indeterminate" />
      <div className="flex items-center gap-4">
        <Skeleton shape="line" width={120} height={16} />
        <Skeleton shape="block" width={80} height={48} />
        <Skeleton shape="circle" width={48} />
      </div>
      <LoadingRegion label="Loading" className="flex flex-col gap-3">
        <SkeletonCard />
        <div className="-mx-4">
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </LoadingRegion>
    </Section>
  );
}

function Gallery() {
  return (
    <>
      <LoadingStates />
      <ButtonStates />
      <Section title="Button">
        <Button size="primary">Primary</Button>
        <Button size="md" variant="outline">
          Secondary
        </Button>
        <Button size="touch" variant="destructive">
          Destructive
        </Button>
        <Button size="touch" variant="danger-outline">
          Danger outline
        </Button>
      </Section>
      <Section title="Chip and Badge">
        <div className="flex flex-wrap gap-2">
          <Chip selected>All</Chip>
          <Chip>Men</Chip>
          <Chip shape="tab">Round 1</Chip>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="live">Live</Badge>
          <Badge tone="open">Open for entries</Badge>
          <Badge tone="finished">Finished</Badge>
          <Badge tone="warn">Warning</Badge>
          <Badge tone="draft">Draft</Badge>
        </div>
      </Section>
      <Section title="Card">
        <Card tone="default">
          <CardContent>Default</CardContent>
        </Card>
        <Card tone="live">
          <CardContent>Live</CardContent>
        </Card>
        <Card tone="filled">
          <CardContent>Filled</CardContent>
        </Card>
      </Section>
      <Section title="Form">
        <Field label="Email" hint="We send a sign-in link." htmlFor="pv-email">
          <input
            id="pv-email"
            className={fieldControlClass}
            placeholder="name@example.com"
          />
        </Field>
        <SearchField placeholder="Search by name" aria-label="Search" />
        <CheckRow label="I understand entries will lock" hint="Hint" />
        <RadioCard
          name="pv-cat"
          title="Men"
          subtitle="9 rounds"
          defaultChecked
        />
        <RadioCard name="pv-cat" title="Women" subtitle="9 rounds" />
        <div className="flex items-center gap-3">
          <Toggle aria-label="Toggle" defaultChecked />
          <Stepper value="×2" decreaseLabel="Less" increaseLabel="More" />
        </div>
        <Accordion
          title="Round 1"
          subtitle="5 targets"
          trailing={<Badge tone="open">WSA</Badge>}
        >
          <p className="text-body text-muted-foreground">Details.</p>
        </Accordion>
        <div className="flex gap-3">
          <StatTile value="12" label="tournaments" />
          <StatTile value="48" label="points" />
        </div>
      </Section>
      <Section title="Status message">
        <StatusDemo />
      </Section>
      <Section title="Notice">
        <Notice tone="ok">Saved.</Notice>
        <Notice tone="error">That did not work.</Notice>
        <Notice tone="warn" title="This user already has a player">
          Linking is not possible.
        </Notice>
        <Notice tone="info">Plain hint.</Notice>
      </Section>

      <Section title="Entries">
        <ul className="flex flex-col gap-2">
          <EntryRow
            name="Jan Novák"
            country="Czechia"
            action={
              <Button variant="danger-outline" size="touch">
                Remove
              </Button>
            }
          />
          <EntryRow
            name="Bence"
            country="Hungary"
            badge={<Badge tone="warn">Child</Badge>}
          />
        </ul>
        <ul className="flex flex-col gap-3">
          <PlayerResultRow
            name="Csöngető Csaba"
            country="Hungary"
            history="Past tournaments: Spring Open 2025"
            note="Private note: Budapest club"
            action={<Button size="touch">Add</Button>}
          />
          <PlayerResultRow
            state="active"
            name="Csaba Kovács"
            country="Romania"
            action={<Button size="touch">Add</Button>}
          />
          <PlayerResultRow
            state="entered"
            name="Csaba Nagy"
            country="Hungary"
            action={
              <span className="text-label font-semibold text-muted-foreground">
                ✓ Entered
              </span>
            }
          />
        </ul>
      </Section>

      <Section title="Headers">
        <div className="-mx-4 flex flex-col">
          <PageHeader
            back={<BackLink href="/tournaments">Tournaments</BackLink>}
            title="Spring Open"
            subtitle="Budapest"
          />
          <TitleBlock
            badge={<Badge tone="open">Open for entries</Badge>}
            title="Winter Cup"
            meta="14 Feb 2027 · Cluj-Napoca"
          />
          <AppBar
            back={<BackLink href="/tournaments">Back</BackLink>}
            title="Spring Open 2026"
            subtitle="Scoring"
            trailing={<Badge tone="live">Live</Badge>}
          />
          <ProfileHeader initials="JN" name="Jan Novák" meta="Czechia" />
        </div>
        <HeroCard
          eyebrow="LIVE NOW"
          title="Spring Open 2026"
          meta="Budapest · 24 shooters"
        >
          <Button variant="outline" size="primary">
            Open leaderboard
          </Button>
        </HeroCard>
      </Section>
      <Section title="Clickable card">
        <ClickableCard className="gap-2 px-4" tone="live">
          <h3 className="text-lead font-bold">
            <CardLink href="/dev/components">Whole card is the link</CardLink>
          </h3>
          <p className="text-body text-muted-foreground">
            Secondary controls sit above the link.
          </p>
          <a
            href="#"
            className="relative z-10 flex h-touch items-center font-semibold text-brand"
          >
            Secondary action
          </a>
        </ClickableCard>
      </Section>
      <Section title="Leaderboard">
        <div className="-mx-4 flex flex-col">
          <ListRow
            rank="1"
            rankTone="accent"
            leader
            name="Jan Novák"
            meta="CZ · Round 3 of 5"
            points="48"
          />
          <ListRow
            rank="2"
            href="/dev/components"
            name="Péter Kovács (clickable row)"
            meta="HU · Round 3 of 5"
            points="44"
          />
          <ListRow
            rank="10"
            rankTone="muted"
            name="Ion Popescu"
            meta="RO · Round 2 of 5"
            points="21"
          />
        </div>
        <div className="dark -mx-4 overflow-hidden bg-background text-foreground">
          <DisplayRow
            rank="1"
            rankTone="accent"
            leader
            name="Jan Novák"
            country="CZ"
            round="Round 3 of 5"
            points="48"
          />
        </div>
      </Section>
      <Section title="Scoring">
        <ScoreSummary
          name="Jan Novák"
          meta="Men · Round 2 of 5"
          points="16"
          unit="points"
        />
        <div className="flex gap-2">
          <SlotTile state="done">S1</SlotTile>
          <SlotTile state="miss">S2</SlotTile>
          <SlotTile state="now">S2</SlotTile>
          <SlotTile state="next">S3</SlotTile>
        </div>
        <div className="flex gap-3">
          <ScoreButton kind="hit">Hit</ScoreButton>
          <ScoreButton kind="miss">Miss</ScoreButton>
        </div>
        <div className="flex gap-3">
          <ScoreButton kind="hit" size="compact">
            Hit
          </ScoreButton>
          <ScoreButton kind="miss" size="compact">
            Miss
          </ScoreButton>
        </div>
        <ShooterRow
          name="Péter Kovács"
          meta="Men"
          progress={3}
          total={5}
          doneLabel="Done"
        />
        <ShooterRow
          name="Jan Novák"
          meta="Men"
          progress={5}
          total={5}
          done
          doneLabel="Done"
        />
      </Section>
      <Section title="Side menu">
        <SideMenuPreview label="Open side menu" />
      </Section>
      <Section title="Bars">
        <div className="-mx-4 flex flex-col">
          <BottomNav label="Scoring sections">
            <NavItem href="/score" active>
              Scoring
            </NavItem>
            <NavItem href="/score">Shoot-offs</NavItem>
            <NavItem href="/score">Board</NavItem>
          </BottomNav>
          <ActionBar>
            <Button variant="outline" size="primary" className="flex-1">
              Cancel
            </Button>
            <Button size="primary" className="flex-1">
              Save
            </Button>
          </ActionBar>
        </div>
      </Section>
    </>
  );
}

export default async function ComponentPreviewPage({
  params,
}: PageProps<"/[locale]/dev/components">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (
    process.env.NODE_ENV === "production" &&
    process.env.COMPONENT_PREVIEW !== "1"
  ) {
    notFound();
  }
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-8 py-4 md:flex-row">
      <div
        id="preview-light"
        className="light min-w-0 flex-1 bg-background text-foreground"
      >
        <Gallery />
      </div>
      <div
        id="preview-dark"
        className="dark min-w-0 flex-1 bg-background text-foreground"
      >
        <Gallery />
      </div>
    </div>
  );
}
