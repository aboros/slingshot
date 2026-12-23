# SlingshotWorld 2 — Product Requirements Document

**Status:** ✅ APPROVED AND FINAL — version 1.0 (supersedes drafts v0.1–v0.3) · **Audience:** Claude Code (implementer), project owner (reviewer)

**This document is approved by the project owner. Treat every decision in it as settled and implement it as written. Do not ask for the decisions recorded here to be re-confirmed. Ask only when something is genuinely unspecified or two requirements conflict, and propose a default when you do. Changes to scope or decisions need the owner's explicit approval.**
**Replaces:** the single-file app in `Balluba22/Slingshot-world` (v1.5.1). The new app replaces the entire old repo, including the Windows `.exe`, the Cloudflare Worker and the GitHub Action.

**Changes since v0.1** (cumulative):
- Entries are per category, so a player can have several entries in one tournament (4.2, 8.7).
- A tournament goes Live only through an explicit Start action, and after that no entries can be added by anyone. An admin can undo a mistaken Start while no shots exist (5).
- Categories are generic and translatable (Men, Women, Kids) or custom free text (4.2, 9).
- WSA ranking is grouped into Men and Women (8.10).
- Children have no user accounts. They are guest entries whose public names are a first name or nickname, so guest fields are optional (4.1, 7, 8.7).
- Limits are soft, not enforced (8.6).
- Production domain is `csuzli.com`; the owner configures infrastructure (3).
- Magic-link emails are English only in v1 (9).
- The importer never publishes children's full names silently (10).

---

## 1. Purpose and context

SlingshotWorld is a tournament scoring and results app for competitive slingshot sports. It is for anyone who runs or takes part in slingshot tournaments, and it is built and maintained by a small group of slingshot enthusiasts. Today it is a single HTML file that keeps all data in each browser's `localStorage`. It works well and the users love it, but it has hit the limits of that design:

- No user accounts; player IDs are assigned per device and can conflict.
- Only one device can score a tournament. Several scorers cannot work in parallel.
- The leaderboard can only be shown on a big screen by mirroring the scorer's screen.
- Publishing results depends on a shared password and a Worker that writes JSON into a Git repo.

**Goal:** rebuild it as a proper multi-user web application with accounts, roles, server-side data, several scorers working in parallel, and a public live leaderboard that runs on its own device.

**Non-goals for v1** are listed in section 12.

### 1.1 Users

| Persona | Needs |
|---|---|
| **Scorer** | Record hit/miss for shooters, quickly, on a phone or tablet. Several scorers work at once. |
| **Organiser** | Create and configure tournaments (categories, rounds, targets, points), sign up shooters, assign scorers, run the event. |
| **Admin** | Approve tournaments, manage users and roles, manage the player database, link old results to new accounts. |
| **Shooter** (adult, with account) | Sign up for open tournaments, maintain a profile, see own results. |
| **Child shooter** | Has **no account**. Appears only as a guest player added by an organiser, under a public-safe name (section 7). |
| **Spectator** | Watch a live leaderboard on a phone or projector. No account. |

### 1.2 Scale

Small. The reference tournament (Tomzoon kupa, 2026-11-07) had 31 shooters, 9 rounds and 1,275 recorded shots. Plan for roughly 200 entries and a few thousand shots per tournament, and tens of simultaneous spectators. These are **design targets, not enforced limits** (see 8.6). Do not build anything for larger scale.

### 1.3 Glossary

- **Entry:** one player in one category of one tournament. A player can have several entries in a tournament, for example "Men" and "Long range".
- **Target line:** the ordered list of targets a shooter shoots in one round.
- **Forfeited round:** a round the shooter skipped. Scores 0, but is not the same as missing every shot.
- **Guest player:** a player record without a user account, created by an organiser or the importer.
- **WSA:** World Slingshot Association, an international governing body for competitive slingshot sports. Rounds can be flagged "WSA" to count toward the yearly WSA ranking. Strict adherence to official WSA rules is out of scope.
- **Observer:** a separate device (phone or projector) that shows the public leaderboard and is not used for scoring.

---

## 2. Principles

1. **Do not over-build.** If a feature is not in this document, do not add it. When in doubt, ask.
2. **Multilingual is first class.** Hungarian, English, Romanian and Czech are all supported in v1 (section 9).
3. **Rules live in a pure, tested module.** Scoring, ranking, shoot-off and WSA logic are plain TypeScript with no framework imports, verified against real data (section 11).
4. **Append-only shots.** Shots are recorded as events. Totals and rankings are derived, never stored as the source of truth.
5. **Database enforces integrity.** Constraints and Row Level Security do the heavy lifting, not UI checks.

---

## 3. Technology

| Area | Decision |
|---|---|
| Framework | Next.js (App Router), TypeScript in strict mode |
| Hosting | Vercel (free tier in development) |
| Backend | Supabase: Postgres, Auth, Realtime, Storage (free tier in development) |
| Domain | Production domain is `csuzli.com`, already owned by the project owner |
| UI | Tailwind CSS and shadcn/ui, default theme. A custom design language comes later. |
| i18n | An established Next.js i18n library (for example `next-intl`), locale in the URL |
| Validation | Zod (or equivalent) at every boundary |
| Tests | Vitest for unit tests, plus RLS tests against the local Supabase stack; a few Playwright flows (section 11) |
| Local dev | Node and the Supabase CLI with its local Docker stack. Schema changes are SQL migrations committed to the repo. |

**Infrastructure is configured by the project owner, not by the implementer.** The owner sets up the domain, the DNS, the Vercel project and the Supabase project, and the email sender for magic links. Claude Code must not try to configure those dashboards. It must document every required environment variable in `.env.example`, and list in the README the redirect URLs and site URL the owner needs to register for authentication (local development and `csuzli.com`).

**Instructions to the implementer:** library APIs change quickly. Check the current official documentation for Next.js, Supabase, `@supabase/ssr`, shadcn/ui and the chosen i18n library before using them, and do not rely on memory. Use the Supabase CLI's own `--help` output rather than guessing commands. If something is unclear, stop and ask.

---

## 4. Domain model (logical)

This is a logical model, not final SQL. The implementer designs the real schema, subject to the constraints listed. Use UUID primary keys everywhere.

### 4.1 People

- **User** (Supabase Auth). Has a **profile**: name, country, photo, email, short bio, links. Accounts are for adults only (section 7).
- **Role flags** on a user: `admin`, `organiser`. Every signed-in user is implicitly a shooter. Roles are additive (an organiser can also shoot).
- **Player**: the platform-wide record of a shooter, managed by admins. Fields:
  - **display name** (required, public): what appears on leaderboards and results. For a guest player this can be a first name or a nickname.
  - **country** (optional).
  - **private note** (optional, visible only to organisers and admins): lets organisers tell apart guests who share a first name (assumption A16). Never shown publicly.
  - optional `user_id`, optional `legacy_id` (the old `id-N`), and an `is_child` flag.
  - **owner** (guests only; an organiser or admin; see "Guest ownership" below).
- **Guest players** have no account. They are created by organisers or by the importer. All guest fields other than the display name are optional, so that children can be entered under a first name or a nickname. When a user signs up, a player is created and linked to them unless an admin links an existing player.
- **`is_child`:** set automatically when a player is added to a Kids category (assumption A12). A player with `is_child` set cannot be linked to a user account, and has no public shooter page. Only an admin can clear the flag.
- **Guest ownership.** A guest is owned by the organiser or admin who first created it. Ownership drives who can see, pick, edit and remove it (issue #47):
  - **Pick:** an organiser can pick account players, their own guests, and guests already entered in a tournament they organise. Admins see all guests.
  - **Edit:** the owner and admins edit a guest (name, country). Another organiser who re-uses a guest can use it in their tournaments but sees it read-only and is told to ask the owner or an admin.
  - **Transfer:** only an admin changes the owner, to any organiser or admin (also to give an owner to a guest that has none). The previous owner loses edit rights; past entries and results do not change.
  - **Existing guests:** imported and earlier guests get an owner from the record of who created them where known, otherwise none. A guest with no owner is visible to admins and to organisers of tournaments it is entered in, and only admins can edit it.
  - **Children:** ownership never widens visibility. Children stay unlinked from accounts and unlisted publicly. The owner sees their child guests in "My guests" with a Child badge.
  - **Remove:** the owner or an admin can remove a guest only while it has no entries; otherwise an admin merges it into another player.
  - **Who can own:** only organisers and admins. Accounts never own anything.
- **Merge/claim:** an admin can link a guest player to a user, or merge two players. All entries of the guest then belong to the resulting player. If both already have an entry in the same category of the same tournament, the admin must resolve the conflict; the system must never silently drop data. **Ownership in a merge:** the player that is removed loses its ownership; the player that stays keeps its own owner (an account has none, a guest keeps its owner). Linking a guest to an account clears its owner. The merge confirmation states this.

### 4.2 Tournaments

- **Tournament**: name, date, venue, owner (organiser), status (section 5), created/updated times.
- **Category** (per tournament). Each category is one of:
  - a **generic category**: `men`, `women` or `kids`. Their names are translated into all four languages. A tournament can use each generic category **at most once**.
  - a **custom category**: free-text name chosen by the organiser (for example "Long range", "Precision", "Adult"). Custom names are not translated.
  An organiser can combine them freely, for example Men + Women + Kids, or only Adult + Child, or Men + Women + Long range + Precision.
- **Round** (per category): round number, **target line** (ordered list of targets), **multiplier** (×1, ×2 or ×3), **WSA flag** (boolean; only available in generic Men and Women categories, see 8.10). Different categories may have different numbers of rounds. Target lines are defined **per category and round, never per player**.
- **Points table** (per category): points for a hit on each target type.
- **Target types** (fixed catalogue in v1): six sizes (3, 4, 5, 6, 7, 8 cm) and six special targets (S1–S6) with their own colours.
- **Rules are copied into the tournament** when it is created or duplicated. Editing a template later never changes an existing tournament.
- **Entry**: a player in one category of a tournament. **Constraint:** at most one entry per (player, category). A player can have **several entries** in the same tournament, one per category. Rules that make some categories mutually exclusive (for example Men and Women) are out of scope for v1 and are not checked.
- **Scorer assignment**: a user assigned to a tournament as scorer. Scorer is an assignment, not a global role.

### 4.3 Results

- **Shot**: entry, round number, position within the target line, outcome (hit or miss), the scoring user, timestamp, and `voided_at` (nullable).
  - **Constraint:** at most one non-voided shot per (entry, round, position). This is the only conflict protection between parallel scorers: a second write for the same slot is rejected and the UI refreshes.
- **Forfeited round**: a per-(entry, round) record meaning the shooter skipped the round. It scores 0 points, has no shots, counts as a finished round, and is excluded from the WSA hit rate. A forfeited round is **not** the same as a round in which every shot was a miss.
- **Shoot-off**: tied entries shoot extra rounds to break a tie (section 8.4). Stored as its own entity with participating entries, the base totals at creation time, rounds and shots.
- **Audit log**: every change to shots, forfeits, entries, rules and roles records who, what and when.

### 4.4 Derived values

For each entry: points, hits, shots, rounds finished, hit rate, rank. Computed by the rules module (section 8), from the shots. Not stored as truth.

---

## 5. Tournament lifecycle

`Draft → Open → Live → Finished`

| Transition | Who | Notes |
|---|---|---|
| Create (Draft) | Organiser | Visible only to the owner and admins. |
| Draft → Open | Admin (approval) | Tournament becomes publicly visible; signed-in adult shooters can sign up. |
| Open → Live | Organiser (or admin) | Only by clicking a dedicated **Start** action. **Never automatic**, and not based on the tournament date or time. Rules are **locked** and **no entries can be added by anyone** from this point. The Start action asks for confirmation and says so. |
| Live → Finished | Organiser (or admin) | Public results page is final. There is no separate "Published" state. |
| Finished → Live | Admin only | Reopen for corrections. Logged. Entries stay locked. |
| Live → Open | Admin only, and only while no shots have been recorded | Recovery from a mistaken Start. Logged. |

- Rules (categories, rounds, targets, points, multipliers, WSA flags) can be edited in Draft and Open. After Live they can only be changed by an admin, and the change is logged.
- **Entries can be added or removed only in Draft and Open.** This is enforced in the database, not only in the UI.
- Shooters can withdraw their own sign-up until the tournament goes Live.
- **Duplicate tournament** (rules and categories only, no shooters or shots) is a v1 convenience, because the old app had a copy function.

---

## 6. Roles and permissions

| Capability | Spectator | Shooter | Scorer (assigned) | Organiser | Admin |
|---|---|---|---|---|---|
| View Open/Live/Finished tournaments, leaderboard, results | ✓ | ✓ | ✓ | ✓ | ✓ |
| Edit own profile | | ✓ | ✓ | ✓ | ✓ |
| Sign up for an Open tournament (not Kids) | | ✓ | ✓ | ✓ | ✓ |
| Record shots / forfeits in assigned tournaments (any shooter) | | | ✓ | ✓* | ✓ |
| Create Draft tournaments | | | | ✓ | ✓ |
| Edit own tournaments, add/remove entries (Draft/Open only), assign scorers | | | | ✓ | ✓ |
| Approve Draft → Open | | | | | ✓ |
| Edit any tournament, reopen Finished, correct scores | | | | | ✓ |
| Manage users and roles | | | | | ✓ |
| Manage the player database, merge/claim players, transfer guest ownership | | | | | ✓ |
| Create guests; pick own guests, account players and guests entered in own tournaments | | | | ✓ | ✓ |
| Edit or remove (no entries) a guest the user owns | | | | ✓ | ✓ |
| Edit or remove any guest | | | | | ✓ |

\* An organiser can score in their own tournaments without a separate assignment.

Any assigned scorer can score any shooter in that tournament. Restricting scorers to certain shooters is out of scope.

**Authentication:** Supabase Auth magic link (email) only. The first admin is seeded manually, for example through a documented seed or SQL step. Further admins are promoted by an admin. Sessions must persist across browser restarts so a scorer is not logged out mid-tournament. The email sender and domain are configured by the project owner (section 3).

---

## 7. Profiles, children and privacy

- Profile fields: name, country, photo, email, short bio, links.
- **Public by default:** name, country and results. **Visible only if the user opts in:** photo, bio, links. **Never public:** email.
- Photos go in Supabase Storage with a size limit (assumption: 2 MB; resize on the client).
- **Children have no user accounts.** Child shooters exist only as **guest players**, added to a Kids category by an organiser. Consequences:
  - Self sign-up is not available for generic Kids categories. Only organisers add entries there.
  - **Guest players are entered under a public-safe name**, such as a first name or a nickname. The display name is the only required guest field. Country and the private note are optional. The app does not try to shorten or rewrite names; it shows what the organiser typed.
  - The form for adding a guest player says, in all four languages, that the display name will be shown publicly and that a first name or nickname is enough.
  - Guest players have no photo, bio or links and no public shooter page.
  - A player flagged `is_child` cannot be linked to an account (4.1).
  - The sign-up screen states that accounts are for adults. The software cannot verify age, so this is a stated rule, not a technical guarantee.
- The private note is visible only to organisers and admins and never appears on public pages, exports or the leaderboard. It exists so organisers can tell apart guests with the same first name. Whether to store any identifying detail about children there is up to each organiser, who can leave the field empty.
- Leaderboard rows with no country simply show no flag.

---

## 8. Functional requirements

Priorities: **Must** = v1 blocker, **Should** = v1 if time allows, **Could** = later.

### 8.1 Rules engine (Must)

A pure TypeScript module with no UI or database imports. All calculations work on **entries**.

- **Shot points:** `points(target type for that category) × round multiplier`, for hits only.
- **Entry total:** the sum of shot points over all non-voided hits in all rounds, plus shoot-off points.
- **Round finished:** all positions in the target line have a non-voided shot, or the round is forfeited.
- **Ranking within a category:** sort by total points descending, then hits descending (display order only). **Rank** = 1 + the number of entries with strictly more points, so ties share a rank. An entry with no shots is not ranked.
- **Hit rate:** hits ÷ shots over non-forfeited rounds.

### 8.2 Scoring screen (Must)

- A scorer opens a tournament they are assigned to and chooses **shooter and round**. If the shooter has several entries, the scorer also picks the category. The app suggests the next unfinished round for that entry.
- A device can hold up to **three active slots** (entry and round each), as in the old app, for scorers who alternate between several shooters. One slot is the default.
- Per slot: the target line is shown with the current target highlighted, large **Hit** and **Miss** buttons, points for a hit (including the multiplier), and **Undo**.
- **Undo** voids the most recent shot of that slot. It never deletes.
- **Skip round (forfeit):** a confirmed action that records the forfeit and scores 0.
- Round and shooter summary when a round completes, and the quickest path to the next shooter.
- Optimistic UI. If the database rejects a shot because the slot is already taken, the UI refreshes and shows who recorded it.
- **Could:** sound effects, vibration and celebration effects behind a toggle (the old app had them).
- No offline mode in v1.

### 8.3 Corrections (Must)

Organisers (own tournaments) and admins can edit recorded shots and forfeits afterwards (the old "Edit scores" screen). Every edit is audit-logged. If an edit changes a base total that a shoot-off depends on, the shoot-off is flagged as stale.

### 8.4 Shoot-off (Must)

Copy the old behaviour:

- Offered when entries tied on a rank (within one category) have **all** finished all their rounds.
- Tied entries shoot a shoot-off round using the **first-round target line of their category**, with the **first-round multiplier**.
- Shoot-off rounds repeat until the tie is resolved. If a new tie remains, offer another round.
- Shoot-off points are **added to the total** and shown separately (for example "+3").
- A shoot-off is valid only while the base totals it was created from are unchanged.

### 8.5 Leaderboard and observer (Must)

**One leaderboard page, configurable by URL parameters.** It is public, requires no login, is read-only, and is designed to run on a separate "observer" device (a phone or a projector), not on any scorer's device.

- Loads the tournament's shots once, subscribes to new ones with Supabase Realtime, and recomputes locally. It is live only while the tournament is Live: a Finished one is loaded once, and an Open one checks whether it has started.
- Rows are **entries**. A player with entries in two categories appears in each category's table.
- **Columns:** rank, country flag (if known), display name, category, points, **rounds finished (for example 3/5)**, hits/shots and hit rate. Shoot-off points shown separately.
- **Tabs** (issue #61): **Combined** (first and default) is one ranked list of all entries, so a player with two entries appears twice, and each row names its category. **By category** shows one table per category. Then one tab per category. A tournament with one category has no tabs.
- **View modes:**
  - *Live:* all shots recorded so far.
  - *After round N:* counts only rounds 1..N and lists only entries that have finished N rounds. This is the fair mid-tournament comparison.
- **Filters:** category (one or several, on the Combined and By category tabs), minimum rounds finished, WSA rounds only.
- **Display mode:** large type, auto-scroll for long lists, a brief highlight on rows that just changed.
- Filter state lives in the URL, so a projector can be set up with a bookmarked link.
- **Should:** the per-round statistics and the "placings after each round" chart from the old app.

### 8.6 Tournament setup (Must)

An organiser sets up a tournament in Draft:

1. Name, date, venue.
2. **Categories:** pick from the generic ones (Men, Women, Kids) and/or add custom ones.
3. For each category: number of rounds, and for each round the target line (targets from the catalogue), the multiplier and the WSA flag (Men and Women only).
4. For each category: the points table for the target types.
5. Entries (section 8.7) and scorer assignment.

Starting defaults, taken from the old app: points 3 cm = 15, 4 = 10, 5 = 8, 6 = 6, 7 = 4, 8 = 2, specials = 10. The organiser can use them as a starting point.

**Soft limits:** the old app capped targets per round at 10, rounds at 10, and players at 50. For this app, use roughly 10 targets per round, 20 rounds per category and 200 entries only as **design and performance targets**. They are **not enforced**. A tournament can exceed them, and nothing may break or be rejected because of them (beyond a sanity cap needed to protect the database from abuse, which the implementer should document).

### 8.7 Sign-up and entries (Must)

- A signed-in shooter can sign up for an Open tournament by choosing one or more of its categories (Kids excluded). Each category gives one entry. Sign-up can be withdrawn until the tournament goes Live.
- Organisers can add and remove entries in Draft and Open. They can pick the existing players they are allowed to pick (section 4.1, "Guest ownership"), or create **guest players** on the spot; the creator becomes the guest's owner. A guest needs only a **display name**; country and private note are optional. Adding a player to a Kids category sets `is_child`.
- When picking an existing player, show country, the private note and past tournaments (organisers and admins only), so guests with the same first name can be told apart.
- At most one entry per (player, category). Exclusive-category rules are not checked.
- **Once the organiser clicks Start (Live), nobody can add entries, including admins.**

### 8.8 Player database and admin (Must)

- Admin screen for users: list, search, grant or revoke `admin` and `organiser`.
- Admin screen for players: list (with each guest's owner; filters All, Guests, No owner), search, create, edit (display name, country, private note), transfer a guest's owner, merge duplicates, link a player to a user (claim), clear `is_child`. Deleting a player who has entries is not allowed. Merge instead.
- Players from the old app are migrated by the importer (section 10).

### 8.9 Profiles and public pages (Must)

- Own profile edit page (section 7).
- Public pages: tournament list (Open, Live, Finished), tournament page, final results, and a shooter page for adult players showing their public profile fields and results history. Players flagged `is_child` have no shooter page.

### 8.10 WSA ranking (Should)

The old app has a "WSA ranking" built from rounds flagged WSA.

- **Groups:** the ranking is grouped into **two global groups, Men and Women**, based on the **generic category** of the entry. Entries in Kids or custom categories are not part of the WSA ranking (assumption A13). The WSA flag can only be set on rounds of generic Men and Women categories.
- For each tournament in a chosen date range (default: the current calendar year), an entry's rate is `WSA hits ÷ WSA shots`, counting only rounds with the WSA flag and excluding forfeited rounds. Entries with no WSA shots in a tournament are skipped.
- A player's score in a group is the **unweighted average of their per-tournament rates** in that group.
- Rank within each group by average descending, then by more tournaments, then by more shots, then by name. Rank = 1 + the number of players with a strictly higher average.
- Show the per-tournament breakdown on click. Two tables: Men and Women.
- A player appears in a group's table only through entries in that group's generic category. A player with entries in both generic categories appears in both tables.
- Strict adherence to official WSA rules is out of scope. Seasonal or frozen rankings are out of scope.

### 8.11 Diplomas and printing (Should)

- A print-friendly diploma page for the top three of each category (display name, category, rank, tournament, date).
- A print-friendly results page and a detailed shot-by-shot page.
- PDF, JPG and ZIP export are **not** in v1. Browser print to PDF is enough.

---

## 9. Internationalisation (Must)

- Languages: **Hungarian (hu), English (en), Romanian (ro), Czech (cs)**, all complete in v1.
- Locale is part of the URL. The default comes from the user's saved preference, then the browser, then English. The language switcher is available everywhere, including the public leaderboard.
- All UI strings are externalised. No hard-coded text.
- Numbers, dates and country names are shown in the active locale.
- Country flags must render correctly on **Windows** too, where flag emoji do not show. Use an SVG flag set and the full ISO country list.
- The old app's translation tables (the `I18N` object in `index.html`) can be mined for wording. Keys will differ.
- **Generic categories (Men, Women, Kids) are translated** into all four languages and always displayed in the viewer's language. **Custom category names, tournament names, venues and guest display names are free text** in whatever language the organiser writes. Translating custom categories is out of scope.
- **Magic-link emails are always in English in v1.** Translated emails are out of scope and no fallback is needed. The sign-in screens themselves are fully translated, and the sign-in screen tells users to expect an English email. The owner configures the email template in the Supabase dashboard; the README should describe what the template needs to contain.

---

## 10. Migration (Must)

A one-time import script in the repo (no UI needed). It is run by an admin against the Supabase project. The implementer designs its command-line interface.

**Inputs:**
- `jatekosok.json`: player export (`app: "slinggame"`, `kind: "players"`, `v: 1`, `players[]` with `id`, `name`, `cat`, `flag`).
- Tournament exports: `eredmenyek/*.json` (`app: "slinggame"`, `v: 1`, `name`, `date`, `venue`, `cfg`). `cfg` holds the roster, per-player results as hit/miss strings (`H`/`M`), per-player lineups, points, round counts per category, multipliers, WSA flags and shoot-off records.

**Behaviour:**
- Create guest players with `legacy_id` from the old `id-N`. No user accounts are created. Adult players later register and an admin links their record.
- **Children's names:** the old data holds full names. Players that the old data places in the children category get `is_child`, and the importer must **not silently publish their full names**. It accepts an optional mapping file (`legacy_id` to public display name). Any child without a mapping is imported with a neutral placeholder display name (for example "Kid 17", using the legacy id), and the report lists them. An admin then renames them in the player screen before the tournament is shown to the public.
- Create the tournament with its generic categories Women, Men and Kids (from the old F/B/C), rounds, targets, points and WSA flags, with status Finished. Create one entry per player.
- Old data stores target lines per player. If all players in a category share the same line for a round, use it. If they differ, **stop and report** the differences. Do not guess.
- Convert the `H`/`M` strings into shot rows, and the old shoot-off records into shoot-off entities.
- Idempotent: running it twice does not duplicate data.
- Print a report: counts imported, anything skipped, any mismatches, and the list of children that still carry placeholder names.

**Acceptance:** after importing the Tomzoon kupa, the new rules engine reproduces the old app's totals and ranks for all 31 shooters (section 11). Tests identify shooters by `legacy_id`, not by name.

---

## 11. Quality requirements

- **Golden-data test (Must):** import `eredmenyek/2026-11-07_Tomzoon_kupa.json` and assert that per-shooter points, hits, shots and ranks match what the old app produces. The four evaluation pages in `eredmenyek/` (`*_elemzes.html`, `*_helyezesek.html`, `*_koronkent.html`, `*_szorzo.html`) hold the expected figures. Extract them as fixtures. Where the old app's own export logic is needed to compute an expected value, say so and ask. **Do not commit children's full names into test fixtures or the repo**; use `legacy_id` and placeholder names.
- **Unit tests (Must):** scoring, ranking with ties, forfeits, entries in several categories, shoot-off eligibility and validity, "after round N", WSA ranking with Men/Women groups.
- **RLS and constraint tests (Must):** for every table, verify that each role can do only what section 6 says, using the local Supabase stack. In particular: a spectator cannot read Draft tournaments, a scorer cannot write to tournaments they are not assigned to, a shooter cannot assign roles, **nobody can add an entry once a tournament is Live**, a player flagged `is_child` cannot be linked to a user, self sign-up to a Kids category is refused, and the private note is never readable by non-organisers and non-admins.
- **End-to-end tests (Should):** a few Playwright flows: sign in with a magic link (local email inbox), score a round, watch it appear on the leaderboard.
- **Performance:** the leaderboard for a 50-shooter tournament loads in a few seconds on a mobile connection, and a new shot appears within about two seconds. Verify Supabase Realtime behaviour for anonymous read access with RLS and the free-tier connection limits before relying on a large audience.
- **Responsive:** the scoring screen is designed for phones and tablets and has large touch targets. The leaderboard works on phones and on 1080p projectors.
- **Security:** RLS on every table, no service key in client code, secrets only in environment variables, input validated on the server.
- **Accessibility:** keyboard-usable forms, sufficient contrast, labelled controls. A full audit is out of scope.

---

## 12. Out of scope for v1

Offline mode; seasonal or frozen rankings; strict adherence to official WSA rules; WSA ranking for Kids or custom categories; mutual-exclusion checks between categories (for example Men and Women) and age-eligibility checks; user accounts for children; translation of custom category names; translated magic-link emails; restricting scorers to certain shooters or lanes; lane or squad scheduling and shooter rotation; self-service claim requests (admins link manually); PDF/JPG/ZIP export; the Windows app; the cloud Worker and the Git-based archive; custom visual design; remote control of the observer display; notifications beyond the magic-link email; payments; configuring domain, DNS, Vercel and Supabase dashboards (done by the owner).

---

## 13. Approved assumptions

Decisions the owner approved together with this document. They are written into the sections above. Implement them as written. (Earlier assumptions from v0.1 and v0.2 were reviewed and are built into the sections above.)

| # | Assumption |
|---|---|
| A16 | A guest player has one required field, the display name. Country is optional. There is an optional **private note** (organisers and admins only) so that guests sharing a first name can be told apart. The note can be left empty. A guest is owned by the organiser or admin who created it (section 4.1, issue #47); organisers get a "My guests" screen listing the guests they own. |
| A17 | The importer gives children placeholder names unless an admin supplies a name mapping, instead of importing the old full names as they are. |

## 14. Open questions

None. The remaining technical unknowns (Supabase Realtime behaviour for anonymous readers, free-tier limits) are verification tasks for the implementer, listed in section 11.

---

## 15. Implementation plan

Build **milestone by milestone, not in one pass.** Each milestone is a GitHub issue, built on its own branch, with a pull request reviewed by the project owner before the next begins. Before each milestone, write a short plan and wait for approval. If a requirement is unclear, ask instead of guessing.

| # | Milestone | Done when |
|---|---|---|
| M0 | **Scaffold:** Next.js, TypeScript, Tailwind, shadcn/ui, i18n with all four locales, Supabase local stack and migrations folder, CI (lint, type check, tests), magic-link auth, role flags, `.env.example`, README with the redirect URLs the owner must register and the email template requirements, `CLAUDE.md` | A user can sign in locally, switch language, and the pipeline passes. |
| M1 | **Schema and rules engine:** full schema with RLS, rules module, importer (including the children's-names handling), golden-data tests | Tomzoon import reproduces the old totals and ranks; RLS and constraint tests pass. **Review the schema carefully before moving on.** |
| M2 | **Users, players, profiles:** profile page and photo upload, admin users screen, player database with guest fields, merge/claim, `is_child` handling | An admin can promote an organiser and link a guest player to a user, and cannot link a child. |
| M3 | **Tournament setup and lifecycle:** generic and custom categories, rounds, targets, points, lifecycle transitions including Start and approval, sign-up, entries and guest creation, scorer assignment, duplicate | An organiser can run a tournament from Draft to Live, and nobody can add entries after Start. |
| M4 | **Scoring:** scoring screen, forfeits, undo, corrections, shoot-off, audit log | Two devices can score different shooters at the same time and a duplicate slot is rejected. |
| M5 | **Leaderboard and observer:** realtime leaderboard, modes, filters, display mode | A separate device shows live results with the configured filters. |
| M6 | **WSA, diplomas and print pages, polish:** WSA ranking (Men and Women), print views, public pages, empty and error states | Results can be printed; WSA matches the old behaviour on the Tomzoon data. |

### Working agreement for Claude Code

- Keep the repo's `CLAUDE.md` current with commands, conventions and decisions.
- Prefer small, reviewable pull requests. Do not add dependencies without saying why.
- Tests come with the code, not after it.
- Never invent CLI commands or library APIs. Check the help output or the documentation, and say so when unsure.
- Keep secrets out of the repo. Document required environment variables in `.env.example`.
- Do not configure external dashboards (domain, DNS, Vercel, Supabase). Document what the owner has to do.
- Never commit real children's names or any personal data from the old exports into the repo.
