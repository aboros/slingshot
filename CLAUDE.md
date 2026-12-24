# SlingshotWorld 2

Tournament scoring and live-results web app for competitive slingshot sports. Replaces an older single-file app that stored everything in the browser.

**The source of truth is `docs/PRD.md`. It is approved and final.** Read it fully before planning any work. Do not re-litigate decisions recorded there. Do not add features it does not list; its section 12 is the out-of-scope list.

## Stack

Next.js (App Router) + TypeScript (strict) · Tailwind + shadcn/ui (default theme) · Supabase (Postgres, Auth, Realtime, Storage) · Vercel · Vitest · Playwright · Zod · an established Next.js i18n library with locale in the URL.

Production domain: `csuzli.com`. Languages: hu, en, ro, cs, all first class.

## How to work

1. **One milestone at a time** (PRD section 15). Before starting, write a short plan and wait for the owner's approval. Do not start the next milestone until the owner has merged the current one.
2. **One branch and one pull request per milestone**, named like `m1-schema-rules`. Open the PR with `gh`. The owner reviews and merges. Never push to `main` directly (the first commit of this repo is the only exception).
3. **PR description:** what changed, how it was tested, anything unspecified you had to decide, and anything the owner must do by hand (dashboards, env vars, redirect URLs).
4. **Tests ship with the code.** Before opening a PR run lint, type check and tests, and fix failures. If you cannot run something, say so in the PR.
5. **When something is unspecified or two requirements conflict:** ask, with a proposed default. Do not guess silently and do not expand scope.
6. **Keep this file current.** When you add a command, convention or decision, update the relevant section here in the same PR.
7. English for code, comments, commits, PR text and docs. User-facing text goes through i18n.

## Commands

Package manager: **pnpm**. Node version is pinned in `.nvmrc` (24).

| Command | Purpose |
|---|---|
| `pnpm dev` | Next.js dev server at `http://localhost:3000` (use `localhost`, not `127.0.0.1`) |
| `pnpm build` / `pnpm start` | Production build / serve it |
| `pnpm lint` | ESLint (includes the purity rule for `src/rules/`) |
| `pnpm typecheck` | `next typegen && tsc --noEmit` (typegen creates the global `PageProps`/`LayoutProps` types) |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm test` | Vitest unit tests (`src/**/*.test.ts`, `scripts/**/*.test.ts`) and the golden test (`tests/golden/`) |
| `pnpm test:rls` | Vitest RLS/constraint tests (`tests/rls/`), needs the local Supabase stack running |
| `pnpm test:e2e` | Playwright (`e2e/`); starts `pnpm dev` itself, needs the local Supabase stack |
| `supabase start` / `stop` / `status -o json` | Local stack (CLI 3.x; config is `supabase/config.jsonc`). Mail inbox: `http://127.0.0.1:54324` |
| `supabase migration new <name>` | Create a migration in `supabase/migrations/` |
| `pnpm db:reset` | `supabase db reset`: re-apply migrations and `seed.sql` locally |
| `pnpm db:types` | Regenerate `src/lib/supabase/database.types.ts` from the local DB (run after every migration; CI fails if it is stale) |

Before every PR run: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build`, and with the local stack up, `pnpm test:rls && CI=1 pnpm test:e2e`. `CI=1` makes Playwright test the production build (`pnpm build && pnpm start`) like CI does; dev mode differs (for example Next adds a `role="alert"` route announcer only in production). CI runs the same (`.github/workflows/ci.yml`).

**Never guess a command, flag or library API.** Check `package.json`, run the CLI with `--help`, or read the current official documentation. When unsure, say so.

## Environment

- Owner's machine has Node (v24), Docker (OrbStack), the Supabase CLI (v3.x) and `gh` (logged in over SSH). Local Supabase runs in Docker.
- Local development uses the local Supabase stack. Database changes are **SQL migrations in `supabase/migrations/`**, never edits made in a dashboard.
- Secrets live in `.env.local` (gitignored). Keep `.env.example` complete and up to date, with a comment on every variable. The service-role key never appears in client code or in the repo.

## Owner-only actions

Do not do these. Prepare what is needed, document it, and ask the owner:

- Anything that changes the **hosted** Supabase project (logging in, linking, pushing migrations, changing auth or email settings).
- Anything in the Vercel, DNS or GitHub settings dashboards (domain, environment variables, redirect URLs).
- Destructive commands of any kind (force-push, deleting branches or data, resetting databases) outside the local stack.

## Architecture rules

- **Rules module:** scoring, ranking, shoot-off, round completion and WSA logic live in a pure TypeScript module (suggested location `src/rules/`). It must not import React, Next.js or Supabase. Enforce this with a lint rule if practical. It is the most heavily tested code in the repo.
- **Append-only shots:** shots are never deleted. Undo sets `voided_at`. Totals, ranks and rounds-finished are derived by the rules module, never stored as the source of truth.
- **Integrity in the database:** constraints and RLS do the real enforcement (one non-voided shot per entry/round/position, no entries once a tournament is Live, no linking children to accounts, and so on). UI checks are only a convenience.
- **RLS on every table**, with explicit policies per role. Write tests for each policy, including the negative cases.
- **Audit log** every change to shots, forfeits, entries, rules and roles.
- **Realtime leaderboard:** load shots once, subscribe to changes, recompute locally. Verify anonymous read access works with RLS before building on it.

## Conventions and decisions (from M0)

- Layout: `src/app/[locale]/…` pages, `src/app/auth/confirm/route.ts` (magic-link token exchange, outside the locale prefix), `src/proxy.ts` (next-intl routing + Supabase session refresh), `src/lib/supabase/{client,server}.ts`, `src/lib/env.ts` (Zod-validated public env), `src/rules/` (pure), `tests/rls/`, `e2e/`.
- Next.js 16: the file is `proxy.ts`, not `middleware.ts`. The app does **not** use `cacheComponents` (the scaffold default was removed: auth pages are cookie-dependent).
- Server Actions cannot read the locale from the URL: forms send a hidden `locale` field, validated with `hasLocale`.
- Roles are boolean flags on `public.profiles` (`is_admin`, `is_organiser`), created by a trigger on `auth.users`. Users cannot write them. The first admin is set by SQL (README, "First admin").
- shadcn was initialised with the CLI default preset (`base-nova`, Base UI primitives). Use `buttonVariants()` on a `Link` for link-styled buttons, not `render`, so the element stays a real link.
- Fonts: Geist with `latin` and `latin-ext` (needed for hu/ro/cs).
- `pnpm-workspace.yaml` `allowBuilds` lists dependency build scripts that are explicitly not run.

## Database conventions (M1)

- Schema overview and permission matrix: `docs/schema.md`. Migrations: `supabase/migrations/`.
- Deny by default: default table privileges for `anon`/`authenticated` are revoked, so every new table needs explicit `GRANT`s, `ENABLE ROW LEVEL SECURITY` and policies in the same migration, plus tests in `tests/rls/` including negative cases.
- Helper/trigger functions live in the `private` schema (not exposed by the API). Policies call `private.*` helpers (`is_admin`, `is_tournament_manager`, `can_score`, ...).
- **Wrap helper calls in policies in a scalar sub-select**: `(select private.is_admin())`, not `private.is_admin()`. Postgres then evaluates them once per statement instead of once per row (issue #42: `players_select` made every organiser read of the table cost ~300 ms at 18,000 players, about 50 times slower). Helpers that take the row (`private.player_is_public(id)`, `can_view_tournament(tournament_id)`) cannot be wrapped; put the cheap role checks first so the `OR` short-circuits.
- **Do not call `can_view_tournament` or `is_tournament_manager` in SELECT policies** (they are SECURITY DEFINER, so Postgres cannot inline them and they run several queries per row; issue #44). For visibility use `tournament_id in (select id from public.tournaments)` (same rule as `tournaments_select`; `rounds` and `category_points` go through `categories`); for manager checks use the organiser flag plus "tournament owned by me" with the role flags wrapped in `(select ...)`. `FOR ALL` write policies are OR-ed into SELECT, so they must be cheap too. Policies on insert, update and delete that touch one row per request may keep the helpers.
- Policies on a table's own `SELECT` must use the row's columns, not a helper that re-reads the table, or `INSERT ... RETURNING` fails (see `tournaments_select`).
- Append-only tables are never deleted from; corrections void rows. Who-did-it columns are plain uuids (no FK).
- Realtime: subscribe first, then load, then re-sync on reconnect (see `docs/schema.md`).

## Rules module and importer (M1)

- `src/rules/` is pure (no React/Next/Supabase; lint-enforced). Plain data in, derived values out: `computeEntryStats`, `computeCategoryStats`, `rankEntries`, round completion, shoot-off helpers (`shootoffCandidates`, `isShootoffStale`, `remainingTies`), `wsaCounts`/`wsaRanking`. Voided rows are ignored everywhere. A shoot-off round counts only once every participant finished it (old behaviour); stale shoot-offs are ignored.
- Legacy importer: `scripts/import-legacy/` (`convert.ts` pure conversion, `cli.ts`, `make-fixtures.ts`). It calls `public.import_tournament(jsonb)` (service role only; one transaction; idempotent on `tournaments.legacy_key`). Scripts import with explicit `.ts` extensions (Node type stripping; `allowImportingTsExtensions`).
- Golden test: `tests/golden/tomzoon.test.ts` (rules vs the old app's numbers, by `legacy_id`); `tests/rls/import.test.ts` does the same through the database. Fixtures are anonymised; never add real names.
- `tests/rls` files run one at a time (`fileParallelism: false`): the import floods Realtime and made the Realtime test flaky.
- PostgREST returns at most 1000 rows per request: page or query per entry when reading many shots.

## Users, players, profiles (M2)

- Auth helpers in `src/lib/auth.ts` (`getViewer`, `requireViewer`, `requireAdmin`, `dbErrorCode`). Admin pages live under `src/app/[locale]/admin/` (layout calls `requireAdmin`; the database remains the real enforcement). Database errors that the UI translates carry a stable code before a colon (`player_is_child: ...`); `dbErrorCode()` extracts it and the message catalogue has an `errors.<code>` key.
- Admin screens are plain server components with server actions and redirects carrying `?result=<code>`; only the profile form is a client component (photo upload straight to Storage after resizing in the browser).
- Generated types treat function arguments as non-null: pass `""` for "not set" and have the SQL function `nullif` it.
- Country names come from `Intl.DisplayNames`; `src/lib/countries.ts` holds the ISO codes. Flag icons (SVG) are not shown yet; they arrive with the leaderboard (M5).
- UI helpers: `Textarea` and `NativeSelect` in `src/components/ui/`.
- Search lists return at most 50 rows per page (PostgREST caps responses at 1000).
- **Player name search (issue #17):** one rule everywhere: every typed word must appear anywhere in the name (substring), in any order, ignoring case and accents. In the browser (`matchesName`, `normalizeName`, `queryWords`, `matchesPrepared` in `src/lib/name-search.ts`; lists that filter per keystroke normalise each name once and use `matchesPrepared`). In the database through `public.search_players()` on the generated column `players.search_name` (Admin → Players and the merge search call it with `supabase.rpc`). Do not use `ilike` on `display_name`. A change to the rule must change both sides; `src/lib/name-search.cases.ts` is the shared table of cases (unit test and `tests/rls/player-search.test.ts`). See `docs/schema.md`.
- **Guest ownership (#47):** `players.owner_id` (organiser or admin who created the guest; nobody for accounts and imported guests), see `docs/schema.md` "Guest ownership" and PRD 4.1. Organisers read account players, own guests and guests entered in their tournaments; the **pick rule** (also own guests, accounts, entered-in-my-tournaments) is enforced by `private.can_pick_player` in the `entries_insert` policy and by `pickable_players()` / `search_players`. Only `transfer_guest_owner` (admin) and `admin_link_player` change `owner_id`; `remove_guest` (owner or admin, no entries). Fixtures that create guests with the service client for an organiser must pass `owner_id` (`createPlayer(name, { owner_id })`) or the organiser cannot see or pick them.
- **Admins see every guest (#51):** `/guests` lists all guests for admins (title "All guests", owner per row, a "Mine" chip); organisers still see only their own. RLS and the pick rule already allowed admins everything; `tests/rls/guest-ownership.test.ts` locks it in (its `pickableIds` helper pages, PostgREST caps at 1000 rows).
- Screens: `/guests` (My guests, organisers and admins; list is client-filtered with `matchesPrepared`) and `/guests/[id]` (owner edits, other organisers read-only, Remove with the no-entries rule); the `(list)` route group holds the list page and its `loading.tsx` so `[id]` keeps `notFound()`. Admin → Players shows the owner per guest (filters `?f=guests|noowner`) and has a transfer view (`?transfer=1`); the merge confirmation carries the ownership note. The Add player picker has All / My guests chips and "Your guest" / "Guest of <name>" badges; `loadPlayerNames` returns `{ names, owners, viewerId, isAdmin }`.
- E2E helpers (`e2e/helpers.ts`): service-role client from `supabase status`, `createUser`, and `signIn` through the real magic-link flow.

## Tournament setup (M3)

- Public pages: `/tournaments` (not Draft; RLS decides) and `/tournaments/[id]` (categories, entries, self sign-up/withdraw for the signed-in user's own player). Organiser screens: `/organiser` (list, create, admin "waiting for approval" list) and `/organiser/[id]` with Status (the first tab: status badge, lifecycle track and next-step card) and `details` (form, Duplicate, Delete), `rules`, `entries`, `scorers`. The layout allows only the owner and admins; the database stays the real enforcement.
- All organiser server actions live in `src/app/[locale]/organiser/actions.ts` and redirect with `?result=<code>`; `resultFor()` (`src/lib/action-utils.ts`) turns a database error into a code (the `code:` prefix of the message, else `forbidden`/`duplicate`/`kidsLinked`/`error`). Every code shown to users needs an `Organiser.results.<code>` key (all four locales).
- The rules editor (`rules/rules-editor.tsx`) is a client component that submits the whole category (points + rounds) as JSON to `saveRules`, validated with Zod and applied by `set_category_rules`. Target catalogue and defaults: `src/lib/targets.ts`.
- Start/undo-Start/Finish/delete require a confirmation checkbox (the Start text says entries lock; Finish stops scoring and shows how many shooters finished every round, computed with `loadProgress`). Status labels: `Status.*`; generic category names: `Categories.*`.
- E2E (`e2e/tournament.spec.ts`) uses one browser context per actor (organiser, admin, shooter).

## Scoring (M4)

- Screens: `/score` (live tournaments you score), `/score/[id]` (scoring board), `/score/[id]/shootoff`, `/organiser/[id]/shots` (corrections, manager only) and `/organiser/[id]/audit`. Access check: `accessLevel()` in `src/lib/scoring-data.ts` (UI convenience; RLS is the enforcement). The header shows "Scoring" to admins, organisers and assigned scorers.
- The scoring board is a client component that writes through the browser Supabase client (RLS and triggers reject bad writes) and re-reads the shooter after every write. A duplicate slot (`23505`) shows who recorded it (`tournament_user_names`). Slots (shooter and round, up to three per device) are remembered in `localStorage` per tournament.
- Pure helpers `nextPosition` and `roundPoints` live in `src/rules/scoring.ts`. Server pages read all shots in pages of 1000 (`loadAllShots`).
- Shoot-off and correction forms disable their buttons until `router.refresh()` has delivered fresh data (`useTransition`), so a quick second tap cannot reuse a stale position.
- Corrections are only possible while the tournament is Live; a Finished one needs an admin reopen first.
- E2E (`e2e/scoring.spec.ts`) seeds a live tournament with the service client and uses one browser context per scorer.

## Leaderboard (M5)

- Public page `/tournaments/[id]/leaderboard` (not Draft; RLS decides). The server renders the first paint (`loadLiveData`); the client component then subscribes to Realtime (`shots`, `forfeits`, `shootoff_shots`, through `useLiveData`), loads, and applies events that arrived during the load (idempotent by row id). It reloads on `SUBSCRIBED` (again 2.5 s later, closing the not-yet-streaming gap), on tab visibility and every 30 s. A new shoot-off is only announced by its first shot, which triggers a reload of the structure tables (they are not in the publication).
- All ranking is local, through `categoryLeaderboard` in `src/rules/leaderboard.ts` ("after round N", WSA-only, minimum rounds; shoot-offs count only in the unrestricted live view; ranks are among the listed entries).
- Tabs (issue #61): Combined (default), By category (`view=categories`), one per category (`cat=<id>`); none with a single category. Display state lives in the URL (`src/lib/leaderboard-options.ts`: `view`, `cat`, `mode=after&round`, `cats` filter, `minRounds`, `wsa`, `display`), written with `history.replaceState` so nothing asks the server. Defaults are omitted; old `?cats=<one id>` links open that tab. Player links have `prefetch={false}` for the same reason.
- **Live only while Live** (leaderboard and statistics, `useTournamentData` in `src/lib/use-tournament-data.ts`): only a Live tournament subscribes and re-syncs. Open and Live ones check the status every 30 s while visible and call `router.refresh()` when it changes; Finished ones do nothing after the first load.
- Leaderboard and statistics share their frame (`src/components/tournament-view.tsx`: `WideView`, `TournamentBar`, `ViewChips`, `useStatusBadge`).
- Flags: `flag-icons` (SVG, so they render on Windows), imported only in the leaderboard component. Names come from `Intl.DisplayNames`.
- Display mode: large type, auto-scroll (paused after interaction, off under `prefers-reduced-motion`), 3 s highlight of rows whose points changed.
- E2E helper `seedLiveTournament` in `e2e/helpers.ts`.

## WSA, print and public pages (M6)

- WSA: `/wsa?from=&to=` (default: current calendar year; an empty value means no limit). Finished tournaments only, generic Men/Women categories, WSA rounds only. `loadWsaSource` (`src/lib/wsa-data.ts`) reads per tournament and counts with `wsaCounts`; `wsaRanking` ranks with the old app's 1e-9 tolerance. The golden test re-implements the old app's WSA logic from the raw Tomzoon export and compares per shooter and rank.
- Print pages under `/tournaments/[id]/print/{results,diplomas,shots}` (any non-Draft tournament, public). Results come from `loadResults` (`src/lib/results-data.ts`, live view of `categoryLeaderboard`); `podium()` gives the diploma recipients (ranks 1 to 3, ties included). Print styling is Tailwind `print:` classes plus an A4 `@page` in `globals.css`; the site header is `print:hidden`.
- Shooter page `/players/[id]`: adults only (`is_child` gives 404), profile fields only through `public_profiles` (opt-ins), results history of the 20 most recent tournaments. Children are never linked from result lists.
- `not-found.tsx` and `error.tsx` live under `[locale]`. Public `[id]` routes have a `loading.tsx` and keep real 404s through the layout checks described under UI-6 (PR 2).
- E2E: `e2e/public.spec.ts`.

## UI redesign: tokens and components (UI-1)

Source: the Paper file "Slingshot World - Proposal" (issue #19). Delivered in four PRs; this section covers PR 1.

- **Tokens** live in `src/app/globals.css`: colours (light in `:root`, dark in `@media (prefers-color-scheme: dark)`; `.light`/`.dark` force a palette for a subtree), `text-label|body|lead|title|heading|display`, radii (`rounded-sm|md|lg|xl|2xl|pill`, named as in Paper, where `xl` is 12px), and touch sizes `h-touch` (48), `h-primary` (56), `min-h-hit` (88). Spacing is Tailwind's default scale, which equals Paper's `--space-*`.
- **Colour names:** `background`, `surface`, `foreground`, `muted-foreground`, `border`, `brand` / `brand-soft` / `on-brand` (Paper's `accent`, renamed because shadcn already uses `accent` for hover surfaces), `hit`, `hit-soft`, `hit-text`, `miss`, `miss-soft`, `warn`, `warn-soft`, `warn-text`. shadcn names (`primary`, `muted`, `destructive`, ...) are aliases of these. Components never take a `dark` prop: they follow the palette of their scope. Display mode wraps its board in `.dark`.
- **Dark mode** follows the device setting; there is no manual switch (not in the PRD).
- **No literal colours or pixel sizes in components**: use tokens. Where Paper uses a one-off size (for example the 72px avatar) it is an arbitrary value next to the component it belongs to.
- **Components:** shadcn primitives in `src/components/ui/` (`Button` gained `touch|md|primary` sizes and a `danger-outline` variant; `Card` gained `tone`), the rest of the Paper set in `src/components/ds/` (`basics`, `layout`, `scoring`, `icons`, all re-exported from `@/components/ds`). `SiteHeader` is `src/components/site-header.tsx` with the dropdown `LanguageSwitcher`. Build a pattern once there; do not rebuild it in a page.
- **`cn`:** import it from `@/lib/utils`, not from `cn`. It registers the font-size tokens, otherwise the class merger mistakes `text-body` for a colour and drops the real colour class.
- **Dropdowns** (language, accordion) are native `<details>`: no JavaScript, keyboard and screen-reader friendly. The header menu is a side sheet (see "UI redesign: side menu").
- **Preview page:** `/[locale]/dev/components` shows every component in light and dark. It is a 404 in production unless `COMPONENT_PREVIEW=1`; `pnpm dev` and the e2e server have it. Its sample text is not translated (developer tool, not product UI). Check new components there.
- Components that need words (labels, `aria-label`s) take them as props, already translated by the caller.

## UI redesign: public pages and leaderboard (UI-2)

- Restyled with the UI-1 components: home, `/tournaments` (status chips in the URL: `?status=live|open|finished`), tournament detail (open: sign-up card, live: leaderboard button plus top 3, finished: podium and print links), login, WSA (`?cat=men|women`, the period form is an Accordion), shooter page (stat tiles from the shown history), 404 and error.
- `<main>` still has `px-4`, so full-bleed components (`PageHeader`, `ListRow`, `ProfileHeader`, ...) get `className="px-0"` or `-mx-4` on those pages. This goes away when every page is migrated (PR 4).
- Leaderboard: rows are `ListRow` inside a native `<details>` (tap to expand: rounds, hits/shots, hit rate, shoot-off points; `data-entry` on the `<details>`). The category chips are the tabs; the "Filters" chip opens a bottom sheet (native `<dialog>`, `FilterSheet`) with the existing controls. Display mode is a fixed full-screen `.dark` board with `DisplayRow` and an auto-scroll on its own scroll container. The Realtime logic is unchanged.
- `buttonVariants()` merges through `cn` now, so link-buttons (`<Link className={buttonVariants(...)}>`) get the variant's border and colour. The `outline` variant sets `text-foreground` (needed on a `.light` or `.dark` subtree).
- `entries` has no foreign key to `tournaments`, so PostgREST cannot embed `entries(count)`: use `entryCounts()` in `src/lib/entry-count.ts`.
- `StatusBadge` wraps the `Badge` component (tones `draft|open|live|finished`).

## UI redesign: scoring flow (UI-3)

- Scoring screens use the UI-1 components: `ScoreButton` (Hit/Miss, at least 88px), `SlotTile` (done/miss/now/next; icon plus words for screen readers, never colour alone), `ShooterRow`, `ScoreSummary`, `AppBar`, `BottomNav`. The tab bar is `src/app/[locale]/score/score-nav.tsx` (Corrections only for managers; Board links to the public leaderboard).
- The shooter list is split into "To shoot" and "Done" with progress. `loadProgress()` (`src/lib/scoring-data.ts`) derives rounds finished and points per entry through the rules module; the board gets it as a prop and calls `router.refresh()` when you go back to the list. Search is `matchesName()` (`src/lib/name-search.ts`): case, accents and word order do not matter; every typed word must appear in the name.
- The shooter list follows every device (#16): `useLiveData` (`src/lib/use-live-data.ts`, shared with the leaderboard) keeps the tournament's shots and forfeits and `progressOf()` derives the marks. The server's `progress` prop is only the first paint; this device's own writes are put into the live rows as soon as they are re-read. `loadAllShots` and `loadAllForfeits` throw on a failed request rather than return a partial list.
- A finished round shows a full "Round n finished" screen with "Next round (Rn)", "Change shooter" and a quiet Undo (so a wrong last shot can still be undone).
- Up to three shooters per device are kept (M4): a chip row appears above the board when there is more than one; "Add another shooter" is under the board. The write path (client Supabase writes, duplicate-slot message, re-read after every write) is unchanged.
- Shoot-offs and corrections use the same buttons and nav; the audit log page only got token and touch-size fixes (it belongs to the organiser screens, UI-4).

## UI redesign: organiser, admin and profile (UI-4)

- Organiser pages (`/organiser`, `/organiser/[id]/...`): `PageHeader` (subtitle carries the status) plus `OrganiserTabs` (#54): a Status chip and an Edit drop button (native `<details>`) listing Details, Rules, Entries, Scorers, then Corrections and Audit log; the button takes the name of the current section. Tests use `openSection()` (`e2e/helpers.ts`). Duplicate and Delete (Draft only) open a `BottomSheet` (`src/components/ds/sheet.tsx`, shared with the leaderboard filters). Forms use `Field` + `fieldControlClass`, confirmations use `CheckRow`, results use `Notice` (`src/components/ds/basics.tsx`: tones ok/error/warn/info, errors are `role=alert`). Use these instead of `Input`/`Label`/`NativeSelect`, which keep the old shadcn look.
- Rules (`rules/`): categories are chips (`?cat=`), `?view=add` is the Add category screen with "Copy rules from" cards, `?view=copy&cat=` copies into an existing category. `RulesEditor` keeps the whole category in client state and saves it as before (`saveRules`); the Round editor is a full-screen view inside it working on a draft (Cancel drops it, Done applies it, "Save rules" writes everything). Copying is `copy_category_rules` (migration `20261220150000_ui4_copy_category_rules.sql`; `add_category` gained `p_copy_from`).
- Entries (redesigned in issue #38, made instant in #42; Paper "Entries / Categories with add buttons"; one Add player sheet in #46, Paper "Add player (#46) / ..."): each category `Accordion` lists its entries (`EntryRow`, Remove) and has one link-button, **Add player**, that opens a full-screen sheet (`FullScreenSheet`, fixed, covers the site header) for that category. The page (`entries/page.tsx`, server) loads the tournament, categories and entries once and hands them to the client component `EntriesView` (`entries-view.tsx`), which owns everything after that:
  - **Opening and closing a sheet is a state change, not a navigation.** The URL (`?add=player&cat=<categoryId>`; the old `user` and `guest` values still open it, see `add-param.ts`; `?cat=` alone opens that accordion) follows through `history.pushState` / `replaceState` / `popstate`, so Back, Forward, reload and deep links work. The sheet's X and Back links are real links with `onClose`; the list behind the sheet stays mounted and is `inert`. A sheet only opens while the tournament is Draft or Open.
  - **Writes update the screen first.** `addEntryAction`, `addGuestAction` and `removeEntryAction` (in `organiser/actions.ts`) return `{ code, entry? }` instead of redirecting; the screen shows the change at once and undoes it if the server refuses. The result is a `Notice` inside the sheet (the page-level `StatusMessage` slot sits under the sheet) or a `StatusMessage` for Remove. The sheet stays open after an add, so several players can be added in a row.
  - **One sheet, two views (#46).** The sheet is the player picker (search text and the create view are state in `EntriesView`). An empty search shows a hint; matches list as before with a quiet "Not them? Create a new player" row under them; no match shows the guest form (`AddGuestForm`) under the search, display name prefilled and following the search text until edited. The row opens the create view ("Create new player", back link "Back to n matches for ..."). A successful create adds the entry, clears the search and returns to the search view; a failure keeps the typed values. The guest form is the only way to create a player here; there is no separate Add guest.
  - **Player names are loaded once** by the `loadPlayerNames` server action (parallel pages of 1000, compact tuples) shortly after the screen mounts, normalised once (`PreparedPlayer.key`), and kept across sheet opens; a new guest is appended to them. `PlayerPicker` filters them while typing with `matchesPrepared` (arrows, Enter adds); notes and past tournaments come from the `playerDetails` server action for the few visible results. With tens of thousands of players switch to a server-side search (`search_players`).
  - `EntryRow` and `PlayerResultRow` live in `src/components/ds/people.tsx`, `FullScreenSheet` in `layout.tsx`. Measure with a production build (`pnpm build && pnpm start`), never the dev server; the PR for #42 has before and after numbers.
- Scorers (issue #57): the same pattern as entries. `scorers/page.tsx` loads once, `scorers-view.tsx` owns the list and the **Add scorer** sheet (`?add=scorer`), `scorer-picker.tsx` searches account players (`loadScorerCandidates`, the shared name rule), and `scorer-email-form.tsx` is the fallback (no match, or "Not them? Add by email") for people without a player record. The owner and admins can assign any account, the owner included (#67); there is no self sign-up for scorers (RLS), and assigning is possible in every status, unlike entries. Actions (`addScorerAction`, `addScorerByEmailAction`, `removeScorerAction`) return a code instead of redirecting. Change the two sheets together when the pattern changes.
- Admin players: the merge confirmation is its own view (`?target=`) with WILL BE REMOVED / STAYS cards; a link that fails with `user_already_linked` redirects with `?existing=<playerId>` and offers the merge.
- Profile form: unchanged behaviour (public opt-in per field), restyled.
- Native form controls inside forms: a styled `<select className={fieldControlClass}>`. The visually hidden checkbox of `CheckRow` cannot be `check()`ed in Playwright: click its label.

## UI redesign: button states (UI-5)

Source: Paper "Button states" (issue #24). Only `Button` / `buttonVariants()` changed.

- **New tokens** (light in `:root`, dark in the dark palette and `.dark`): `brand-hover`, `brand-pressed`, `miss-hover`, `miss-pressed`, `miss-soft-pressed`, plus `control` (resting fill of outline buttons: `background` in light, `surface` in dark) and `control-quiet` (hover and disabled fill of outline buttons: `surface` in light, `background` in dark). The last two exist because Paper's secondary fill swaps between palettes, which a single existing token cannot express.
- **States:** hover = dedicated fill (outline: `control-quiet`, danger outline: `miss-soft`); pressed = pressed fill, 1.5px border in the variant colour and a 3px **inset** `surface` frame; focus (`focus-visible` only) = 2px `background` gap plus a 2px outer `brand` ring (brand for every variant); disabled = `control-quiet` fill, `border` outline, `muted-foreground` text and `pointer-events-none` (no opacity).
- The state classes use `[&:is(:hover,[data-force=hover])]`-style selectors, so the preview page can force a state with `data-force="hover|pressed|focus|disabled"`. Do not use `data-force` outside `/dev/components`.
- The preview page has a "Button states" matrix (variant x state, light and dark); `e2e/components.spec.ts` checks disabled, the focus ring and pressed.

## UI redesign: loading feedback, primitives (UI-6, PR 1)

Source: issue #25. PR 1 of 2 covers the primitives; PR 2 (screens) is described in the next section.

- **Components** (`src/components/ds/`, re-exported from `@/components/ds`): `Spinner` (decorative, or a status region when given `label`), `Skeleton` (line/block/circle), `SkeletonRow`, `SkeletonCard`, `LoadingRegion` (`role="status"`, `aria-busy`, sr-only label; wrap a whole loading screen once), `ProgressBar` (determinate with `value`, otherwise indeterminate), `SubmitButton`. Skeletons carry no text; the label comes from `Common.loading`, passed in by the caller.
- **Motion:** `skeleton-pulse` (55% to 100% opacity) and `progress-grow` live in `globals.css`; the spinner uses `animate-spin`. All three stop under `prefers-reduced-motion`.
- **Button `loading` prop:** spinner before the label, label and variant colours kept, `aria-busy`, not clickable. It is implemented with Base UI `disabled` + `focusableWhenDisabled`, so the element has `aria-disabled` but not the `disabled` attribute (and no grey disabled look). Do not pass an event handler from `Button` itself: it is rendered in server components.
- **Server Action forms** use `SubmitButton` (`useFormStatus`) instead of `<Button type="submit">`, including inside `useActionState` forms. Client code with its own pending state (`useTransition`) uses `<Button loading={...}>`. Keep the label while loading; do not swap it for "Saving…".
- **Navigation feedback:** `Link` from `@/i18n/navigation` is our wrapper (`src/i18n/link.tsx`) that reports `useLinkStatus` pending to `NavProgress` (`src/components/nav-progress.tsx`), the bar under the site header. `useLinkStatus` only works inside a `Link`, hence the wrapper; `redirect`/`usePathname`/etc. are still next-intl's.
- The preview page has a "Loading" section; `e2e/components.spec.ts` and `e2e/auth.spec.ts` cover the busy state and reduced motion.

## UI redesign: loading screens (UI-6, PR 2)

- **Loading screens:** `loading.tsx` per route area (public `tournaments`, `tournaments/[id]`, leaderboard, `print`, `players/[id]`, `wsa`; private `score`, `score/[id]`, `organiser`, `organiser/[id]`, `admin`, `profile`), one-liners over `src/components/loading-screens.tsx` (`ListLoading`, `DetailLoading`, `FormLoading`, `BoardLoading`). Paper only has the tournaments list, detail, leaderboard, scoring board and organiser form; the others reuse those shapes.
- **Public pages must keep real 404s.** A `loading.tsx` streams a 200 before a page can call `notFound()`, so the existence check lives in `[id]/layout.tsx` (`tournaments/[id]`, `players/[id]`, plus `leaderboard/` and `print/` for the Draft rule), using the `React.cache` loaders in `src/lib/public-head.ts` (`getTournamentHead`, `getPublicPlayer`; pages reuse them, so there is one query). `e2e/loading.spec.ts` asserts HTTP 404 for unknown ids and drafts on every one of these routes.
- **A `loading.tsx` wraps every route below it**, including nested layouts: a `loading.tsx` at `tournaments/` would stream a 200 ahead of `tournaments/[id]/layout.tsx`. That is why the list page lives in the `tournaments/(list)` route group next to its own `loading.tsx`. Never put a `loading.tsx` above a route that relies on a layout `notFound()`.
- **Suspense:** the finished-tournament podium (`tournaments/[id]/standings.tsx`) and the shooter's stats and history (`players/[id]/history.tsx`) stream in their own boundaries. The leaderboard gets no skeleton for live updates.
- **Scoring board:** the pressed Hit/Miss shows a spinner (`ScoreButton` `loading`) and an sr-only `Score.saving` status while the insert runs. Shots are still not optimistic: nothing looks recorded until the re-read.
- A client navigation to a route that was not prefetched keeps the old page and shows only the header progress bar; the skeleton appears when the loading shell was prefetched or on a full page load.

## UI redesign: side menu (issue #29)

- The header menu is a right-hand sheet on a native modal `<dialog>` (like the leaderboard `FilterSheet`; no dependency, `showModal()` gives focus trap, Escape and focus return). `SiteHeader` (server) computes the links by role and the footer (Sign out form with the existing `signOut` action, or a Sign in link) and passes them to the client `HeaderMenu` (`src/components/header-menu.tsx`), which owns the open state, marks the current page (`aria-current="page"`) and closes on a link tap and on route change.
- `SideMenu`, `MenuItem`, `MenuLabel` live in `src/components/ds/menu.tsx`. New token `scrim` (`bg-scrim`, `backdrop:bg-scrim`; light `#0b122080`, dark `#000000b3`). The slide-in is the `.side-sheet` keyframes in `globals.css` (off under reduced motion). Page scroll is locked through `document.body.style.overflow` while open.
- The language switcher stays in the header. `Nav.close` and `Nav.admin` were added in all four locales. Preview: "Side menu" on `/dev/components`; e2e in `e2e/menu.spec.ts`.

## UI redesign: whole-card links (issue #35)

- Cards and rows that link somewhere are one stretched link: `CardLink` (`src/components/ds/layout.tsx`) has an `::after` covering its positioned parent. `ClickableCard` (Card plus `relative`, hover, pressed and focus states) holds a `CardLink`; `ListRow` takes an `href` and wraps its name in one. `LinkCard` shares the same states. Build new clickable cards from these, not with `onClick` on a `div`.
- Secondary controls inside a clickable card need `relative z-10` (the sign-up button on Open tournament cards). A card has one link plus one stop per secondary control.
- Destinations: tournament list Live card goes to the leaderboard, Open and Finished to the detail page; the scoring list card to `/score/[id]`; WSA, history and podium rows to the player or tournament they named before. Children stay unlinked. Leaderboard rows are native `<details>` and keep tap-to-expand.
- Preview: "Clickable card" and the clickable row on `/dev/components`; e2e in `e2e/clickable-cards.spec.ts`.

## UI redesign: status message (issue #34)

- **One component for feedback after an action:** `StatusMessage` (`src/components/ds/status-message.tsx`, from `@/components/ds`). Tones `success|error|warning|info` (existing tokens only), edge to edge with a 1.5px bottom border, 24px icon, text, 48px close button, 3px timer line. Errors are `role=alert`, the rest `role=status`.
- **One slot:** `StatusMessageProvider` and `StatusMessageSlot` are mounted in `src/app/[locale]/layout.tsx`, between `SiteHeader` and `<main>`. The message is in page flow (pushes content down), shows 5 s (`STATUS_DURATION_MS`), slides in 250ms / out 200ms (`status-*` keyframes in `globals.css`; fade under reduced motion). Hover or focus inside pauses the timer; a new message replaces the current one; closing returns focus to the previous element.
- **Triggering:** server pages that read `?result=<code>` render `<ResultFlash tone message />` (client; shows it once and removes `result` from the URL with `history.replaceState`). Client components call `const { show } = useStatusMessage(); show({ tone, message })` (profile form, rules editor, scoring writes). The text still comes from the existing result keys; `resultFor()` and the redirects are unchanged.
- **Use `Notice`, not this,** for persistent page hints (locked entries, WSA note, merge conflicts) and validation next to a field (photo upload error).
- Preview: "Status message" on `/dev/components` (buttons fire the live slot); e2e in `e2e/status-message.spec.ts`. There is no jsdom in the repo, so timer, pause, replacement and reduced motion are covered by Playwright, not component unit tests.

## Save bar and changed fields (#53)

- Every edit form saves through one pinned `SaveBar` (`src/components/ds/save-bar.tsx`): it slides in only while the form has unsaved changes, has a quiet Discard and a full-width Save, and shows "Saving…" (spinner on Save), "Saved" (about 2 s, then slides away) or the error (stays, changes kept). It is `inert` and `aria-hidden` while hidden; wide variant (one row) from 768px.
- `DirtyForm` is the `<form>` to use: it renders the bar inside itself and reads dirtiness from the fields (current value against `defaultValue`/`defaultChecked`), so it stays right after a save refreshes the defaults. Changed fields get `data-changed` (info border and ring) and, inside a `Field` (now `data-field`), a "Changed" tag from `SaveBar.changed`; a `[data-unit]` ancestor (a user card) is marked and counted for `unitsMessage` ("{count} users changed"). Server Action forms that redirect need nothing more; `useActionState` forms pass `error` and `savedSignal`; state held outside the DOM (profile photo) uses `extraDirty` and `onDiscard`. The rules editor keeps its own state and uses `SaveBar` directly with a baseline.
- Admin users: one form for the page, role checkboxes inline per user, `setRoles` writes only users whose flags differ from the hidden `orig` values.
- New tokens `info`, `info-soft`, `info-text` (light and dark). A form that is only for read-only viewing still renders a hidden bar.
- Not covered: a preview section on `/dev/components`.

## Statistics (#9)

- Public page `/tournaments/[id]/statistics` (not Draft; layout check and `loading.tsx` like the leaderboard), linked from the leaderboard and the tournament page. Tabs "Round by round" and "Ranking progression"; views are one category (default, the first) or combined. URL: `tab`, `cat`, `view=combined` (`src/lib/statistics-options.ts`), written with `history.replaceState`. Highlighted chart lines are not in the URL.
- All numbers come from `roundTable` and `progression` (`src/rules/statistics.ts`). A round column ranks only entries that finished all rounds up to it; a category with fewer rounds keeps its total and is still ranked (dashed line); a valid shoot-off adds a last column. Ties: separate lines and rows by points, hits, name, with the shared rank as label.
- The chart is plain SVG: five slots, each with its own colour and marker shape. A scrolling table needs `relative` on its scroller, or the absolute `sr-only` texts widen the whole page.

## Forms after a save (#40)

- A `useActionState` form with uncontrolled fields (`defaultValue`) is reset by React after the action. The action must therefore call `revalidatePath("/", "layout")` on success, so the new server data arrives in the same response and becomes the new `defaultValue`. Forms that redirect (`?result=`) already get fresh data. Audit result: profile fixed; the rules editor keeps its own state (also revalidates now); the rest redirect or update client state.
- Test: `e2e/admin.spec.ts` ("keeps the saved values").

## Number fields (#62)

- Do not bind a `type="number"` input to a number in state: an emptied field turns back into 0 and a leading zero stays. Keep the typed text while the field has focus (`PointsInput` in `rules-editor.tsx`: `type="text"`, `inputMode="numeric"`, empty counts as 0 and shows 0 on blur).

## i18n

- No hard-coded user-facing strings. Every new string is added to **all four locales** in the same PR.
- Generic categories (Men, Women, Kids) are translated. Custom category names, tournament names and guest names are free text and are not.
- Country flags must be SVG-based so they render on Windows.
- Magic-link emails are English only in v1.

## UI

- shadcn/ui and Tailwind with the **default theme**. No custom design system yet.
- The scoring screen and the leaderboard are custom layouts built from the same components. Scoring needs large touch targets (phones and tablets). The leaderboard must work on phones and on 1080p projectors.

## Privacy and data

- **Never commit personal data**, in particular children's names, from the old exports or anywhere else. Test fixtures use `legacy_id` and placeholder names.
- Children have no accounts and are guest players under public-safe names. See PRD sections 4.1 and 7.
- The old app's source (`Balluba22/Slingshot-world`, public) may be cloned read-only in a temporary directory outside this repo for reference (translation wording, scoring behaviour). Do not copy its data into this repo.

## Dependencies

Prefer the platform and the libraries already chosen. Do not add a dependency without saying why in the PR.

## Definition of done (every milestone)

The milestone's "done when" criterion in PRD section 15 is met, tests pass, `.env.example` and the README are current, this file is current, and the PR description lists anything the owner must do by hand.
