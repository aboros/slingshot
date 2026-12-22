# Database schema (M1)

Implemented in `supabase/migrations/` (`*_m1_schema.sql`, `*_m1_rls.sql`). This page is a review aid; the migrations and `tests/rls/` are the source of truth. PRD references are in brackets.

## Principles

- **Integrity lives in the database.** Constraints and triggers hold for every actor, including admins and the service role. RLS decides who may *attempt* an operation.
- **Deny by default.** `anon` and `authenticated` get no table privileges except the explicit grants in `*_m1_rls.sql`; default privileges for new tables are revoked, so every future migration must grant explicitly. RLS is enabled on every table.
- **Append-only history.** Shots, forfeits and shoot-off shots are never deleted. Undo and corrections set `voided_at` (the server sets the time and `voided_by`). Totals and ranks are derived, never stored.
- **"System"** = a session without an end-user JWT (`auth.uid()` is null): migrations and the service role (the importer). It may make any *legal* lifecycle transition but is still bound by every integrity rule below.
- **Who-did-it columns** (`created_by`, `scored_by`, `voided_by`) are plain uuids with no foreign key, so deleting an account can never rewrite or block history. The scoring user is always set from the caller by a trigger.
- Helper functions live in the `private` schema, which the Data API does not expose.

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | Role flags `is_admin`, `is_organiser` per auth user (created by trigger at sign-up) | Users cannot write it; admins can change the flags (column-level grant + policy) |
| `players` | Platform-wide shooter record. Guests have no `user_id` | `display_name` 1–100 chars; `country` ISO-2; `user_id` and `legacy_id` unique; `CHECK (NOT (is_child AND user_id IS NOT NULL))` |
| `player_private_notes` | Private note, organisers/admins only (own table, so no public read can ever include it) | 1–1000 chars |
| `tournaments` | Name, date, venue, owner, `status` (`draft/open/live/finished`), `legacy_key` | Created as draft only; lifecycle trigger (below) |
| `categories` | Per tournament; either a generic `kind` (`men/women/kids`) or a custom `name` | XOR check; a generic kind at most once per tournament; at most 20 per tournament |
| `rounds` | `(category, round_number)`, ordered `target_line` (3–8 cm sizes, 101–106 = S1–S6), `multiplier` 1–3, `is_wsa` | Line 1–100 targets of valid types; WSA only in generic Men/Women; ≤100 rounds per category; cannot delete/shorten below recorded shots |
| `category_points` | Points per target type per category | Valid type, points ≥ 0 |
| `tournament_scorers` | Scorer assignment (not a global role) | |
| `entries` | A player in one category of a tournament | `UNIQUE (player, category)`; composite FK keeps `tournament_id` consistent with the category; ≤2000 per tournament |
| `shots` | `(entry, round_number, position, hit)` + `scored_by`, `voided_at/by` | `UNIQUE (entry, round, position) WHERE voided_at IS NULL`; position within the round's line |
| `forfeits` | One live forfeit per (entry, round) | Excludes shots in that round and vice versa |
| `shootoffs`, `shootoff_entries`, `shootoff_rounds`, `shootoff_shots` | Shoot-off entity with `base_totals` jsonb ({entry_id: total}) captured at creation | Members from one category; shot positions within the category's first-round line; same append-only rules as shots |
| `audit_log` | Who/what/when for shots, forfeits, entries, rules, lifecycle, scorers and role changes | Written only by triggers; read by admins and the tournament's organiser |

Sanity caps (PRD 8.6) are database constraints only to protect against abuse: 100 targets per round, 100 rounds per category, 20 categories per tournament, 2000 entries per tournament.

## Lifecycle (PRD 5) — `tournaments_guard` trigger

| Change | Who |
|---|---|
| Draft → Open (approval) | admin |
| Open → Live (Start) | owning organiser or admin |
| Live → Finished | owning organiser or admin |
| Finished → Live (reopen) | admin |
| Live → Open (undo Start) | admin, and only while no shot/forfeit/shoot-off shot row exists (voided rows count) |
| anything else | refused |

Only an admin can change the owner. Only Draft tournaments can be deleted.

## Rules of the database

- **No entries once Live — for everybody.** `entries_guard` refuses insert/delete unless the tournament is draft/open, including admins and the service role. Entries are otherwise immutable; the only permitted update is re-pointing `player_id` (merge/claim, M2).
- **Rules lock.** Categories, rounds and points are editable by the owner in Draft/Open; from Live on only an admin can change them, and every change is audit-logged.
- **Shots, forfeits, shoot-off shots are written only while the tournament is Live.** Corrections after Finished therefore need an admin reopen (logged), as the PRD describes.
- **Undo rules.** A scorer can void only the latest live shot of a round (and only their own forfeit); the owning organiser and admins can void any (corrections, PRD 8.3).
- **Children.** Adding a player to a generic Kids category sets `is_child`; a player linked to an account is refused there; `is_child` players can never be linked; only an admin can clear `is_child`.

## Who can do what (RLS)

`R` read, `W` write. "Public" = anonymous visitors too.

| Table | Public / spectator | Shooter (own player) | Assigned scorer | Owning organiser | Other organiser | Admin |
|---|---|---|---|---|---|---|
| tournaments, categories, rounds, points | R if not Draft | same | same | R/W own (any status for R; rules lock applies) | R if not Draft | R/W all |
| entries | R if tournament not Draft | R; insert/delete own entry in an **Open** tournament, never Kids | R | R/W (Draft/Open) | R if not Draft | R/W (Draft/Open) |
| players | R only if in a non-Draft tournament entry | + own player (R/W name, country) | same as public | R account players, own guests and guests entered in own tournaments; create guests (becomes owner); edit and remove (no entries) own guests | R account players, own guests, guests entered in own tournaments; edit and remove own guests only | R/W all, transfer owners, delete if no entries |
| player_private_notes | – | – | – | R/W | R/W (any organiser) | R/W |
| tournament_scorers | – | R own | R own | R/W own tournament | – | R/W |
| shots, forfeits, shoot-offs | R if not Draft | R | R/W (Live only) | R/W (Live only) | R if not Draft | R/W (Live only) |
| audit_log | – | – | – | R own tournaments | – | R |
| profiles | – | R own | R own | R own | R own | R all, change role flags |

## Guest ownership (issue #47)

Migration `…_guest_ownership.sql`. PRD 4.1.

- `players.owner_id` (plain uuid, no foreign key, like the other who-did-it columns): the organiser or admin who owns the guest. `CHECK (owner_id IS NULL OR user_id IS NULL)`: an account holder has no owner. Children are guests and can be owned. Backfilled from `created_by`, else the audit log's "player created" actor, when that user is an organiser or admin; otherwise null (imported guests).
- `players_owner_guard` trigger: a guest created by an organiser or admin is owned by them (any client-sent `owner_id` is overwritten; account players get none). Afterwards `owner_id` changes only inside `transfer_guest_owner` and `admin_link_player` (they set the transaction-local flag `private.owner_change`); a direct update is refused, also for admins. Service role and migrations (no `auth.uid()`) are not restricted.
- **Visibility (`players_select`):** admins all; the user's own player; an organiser reads account players (`user_id` not null), their own guests, and guests entered in a tournament they own (an uncorrelated `id in (select player_id from entries where tournament_id in (select id from tournaments where owner_id = me))`, evaluated once per statement); everything else only through `player_is_public` (a non-Draft entry) as before. Ownership never widens visibility. Because `player_is_public` still lets an organiser read a guest of another organiser who is in a public tournament, the **pick rule** is enforced separately:
  - `private.can_pick_player(player)` (used by the `entries_insert` policy for the manager path): admin, account players, own guests, guests entered in the caller's tournaments. An organiser cannot enter a guest they may not pick, even if they know its id.
  - `public.pickable_players()` (the Add player search; `SECURITY INVOKER`) and `search_players` apply the same rule inline.
- **Edit:** `players_update_owner` (organiser flag, guest, `owner_id = me`) and the existing admin policy. A guest with no owner is admin-only.
- **Functions** (all `EXECUTE` for `authenticated` only; the sensitive ones check their own rules): `transfer_guest_owner(player, new_owner)` (admin; the new owner must be an organiser or admin; not for accounts), `remove_guest(player)` (admin or the owner; refused with `guest_has_entries` while the guest has any entry, also in other organisers' tournaments), `guest_owner_names(ids)` (organisers and admins; names of staff only, profiles are otherwise private), `list_staff()` (admin; the transfer choices and owner names), `guest_entry_counts(ids)` (entries and tournaments of guests the caller owns), `guest_tournaments(player)` (tournaments a pickable guest is entered in; another organiser's Draft stays hidden).
- **Audit:** `players` is audited, so creation (owner in `new_data`), transfer (old and new owner), removal and the removed side of a merge (owner in `old_data`) are logged. These rows have no tournament and are read by admins only.
- **Merge and link:** the removed player's ownership disappears with it; the one that stays keeps its owner (an account has none). `admin_link_player` clears the owner. The admin merge confirmation says so.
- `players.owner_id` is readable by anyone who can read the row (as `created_by` is); it is a user id only.

## Realtime (PRD 8.5, 11)

`shots`, `forfeits` and `shootoff_shots` are in the `supabase_realtime` publication. `tests/rls/realtime.test.ts` verifies that an **anonymous** client with a `tournament_id` filter receives inserts and voids of a Live tournament in well under 2 s under RLS.

**Finding for M5 (implemented in `leaderboard.tsx`):** `SUBSCRIBED` can arrive slightly before the server streams changes for that subscription; a write in that gap is not delivered. The leaderboard must subscribe first, then load the current shots, and re-load on reconnect — not load-then-subscribe.

M5 added no migration: the shoot-off structure tables (`shootoffs`, `shootoff_entries`, `shootoff_rounds`) are not in the publication, so the leaderboard reloads them when a `shootoff_shots` insert arrives. `tests/rls/leaderboard-read.test.ts` checks every anonymous read the page does, that a Draft stays hidden, and that loading 300 shots (a 50-shooter tournament) takes well under 2 s.

## Legacy import function

`public.import_tournament(payload jsonb)` (migration `…_m1_import_function.sql`) creates players (by `legacy_id`, existing ones untouched), a tournament with categories, points, rounds, entries, shots and shoot-offs, and walks it draft → open → live → finished as the system actor (so audit rows say "system" and imported shots have `scored_by` null). One transaction; returns `exists` if `legacy_key` was imported before. `EXECUTE` is granted to `service_role` only.

## Profiles, avatars and admin functions (M2)

Migration `…_m2_profiles_players.sql`.

- `profiles` gains `display_name`, `country`, `bio`, `links` (≤5 `https://` URLs), `photo_path` and the opt-ins `show_photo/show_bio/show_links`. Profiles are written **only** through `public.save_profile(...)`, which also creates the user's player at the first save (linked by `user_id`) and keeps its display name and country in sync. Empty strings mean "not set". Users still cannot write role flags; an admin cannot remove their own admin role (`profiles_guard`).
- `public.public_profiles` (view, readable by anyone): name and country; photo, bio and links only when opted in; never the email, never a child, nobody who has not saved a profile.
- Storage bucket `avatars`: public read by URL (paths contain the user id and a random name), 2 MB, JPEG/PNG/WebP, write/delete only inside the user's own `<user id>/` folder.
- Admin-only functions (they check `private.is_admin()` themselves; callable by `authenticated`, refused otherwise): `admin_list_users` (with email, search, max 50 per call), `admin_link_player`, `merge_conflicts`, `merge_players`. Linking refuses children, already-linked players and users that already have a player. Merging moves entries, combines private notes, carries over `legacy_id` and `is_child`, and **refuses** anything that would lose data (same-category entry conflict, two legacy ids, over-long combined note, source with an account, child result linked to an account).
- `players` is now audited (create, rename, link, clear `is_child`, merge, delete); these rows have no tournament, so only admins read them.

## Player search (issue #17)

Migration `…_player_search.sql`.

- `players.search_name` is a generated, stored column: the display name lowercased, without accents (`unaccent`, extension in the `extensions` schema) and with punctuation turned into single spaces. It is computed by `private.search_text()`, an `IMMUTABLE` wrapper around `unaccent` with an explicit dictionary (needed for a generated column). Nothing writes it by hand.
- `public.search_players(p_query, p_exclude, p_limit, p_offset, p_filter)` returns player rows (id, display name, country, `is_child`, `user_id`, `legacy_id`, `owner_id`) whose `search_name` contains **every** typed word anywhere, in any order, ordered by name. It is `SECURITY INVOKER`, so RLS on `players` still decides what a caller sees; `EXECUTE` is for `authenticated` only (not `anon`). `p_filter` is `''` (all), `'guests'` or `'noowner'`. For non-admins it applies the pick rule of "Guest ownership" below. Used by Admin → Players and the merge search.
- The Add player picker and the scoring list filter in the browser with the same rule (`matchesName`, `src/lib/name-search.ts`). `src/lib/name-search.cases.ts` is a table of cases (Hungarian, Romanian, Czech) run through both implementations. Known difference: `unaccent` also folds letters without a Unicode decomposition (for example `ł` to `l`), which the TypeScript side does not; none of the supported languages needs it.
- No trigram index: the search scans `search_name`, which is fine for thousands of players. Add a `pg_trgm` index if the table grows into the hundreds of thousands.

## Performance of the players policy (issue #42)

Migration `…_players_select_initplan.sql`. `players_select` calls `private.is_admin()` and `private.is_organiser()` first; they are wrapped as `(select …)` so Postgres runs them once per statement instead of once per row. Same rule and result. Reading all 18,000 players as an organiser went from about 300 ms to about 7 ms per request. The rest were fixed in `…_rls_initplan_helpers.sql`: tournament children (`entries`, `shots`, `forfeits`, `shootoffs`, `shootoff_*`, `categories`) use `tournament_id in (select id from public.tournaments)` instead of `private.can_view_tournament(tournament_id)` (same rule as `tournaments_select`; `rounds` and `category_points` use `category_id in (select id from public.categories)`). Manager checks (`audit_log_select`, `tournament_scorers_select`, the `FOR ALL` write policies of `categories`, `rounds`, `category_points`) are "organiser flag and tournament owned by me" with the role flags wrapped, and the role-only checks of `tournaments_select`, `players_*`, `player_private_notes_all` and `profiles_*` are wrapped. Visible rows are unchanged (all RLS tests pass). One tournament's 1,275 shots: about 20 ms to about 1 ms; an unfiltered read of 20,000 entries: 2.3 s to 2 ms. Write policies using `can_score` stay (one row per request). A read of a tiny table now costs about 1 ms of planning for the sub-query.

## Tournament setup (M3)

Migration `…_m3_tournament_setup.sql`. The functions run as the caller (security invoker), so RLS, the rules lock and the sanity caps from M1 apply unchanged.

- `tournaments.approval_requested_at`: "approval requested" flag (no extra lifecycle state, PRD 5). `request_approval(tournament, requested)` sets or clears it (owner or admin, Draft only, needs at least one category with a round). It is cleared when the tournament leaves Draft. Admins list the requests oldest first.
- `add_category(tournament, kind, name, copy_from)`: a generic or custom category with the starting rules (old app's points, one round of 8-7-6-5-4 cm at x1), or, when `copy_from` is given, with a copy of that category's rounds and points (same transaction).
- `copy_category_rules(from, to)` (UI-4, #18): copies rounds and points of one category into another of the same tournament (a copy, not a link; extra rounds and points of the target are removed). SECURITY INVOKER, so RLS and the rules lock apply. The WSA flag is copied only when the target is a generic Men or Women category.
- `set_category_rules(category, points, rounds)`: replaces a category's points and rounds in one transaction (rounds are updated in place by number, extra ones deleted). Refused when the rules are locked (Live/Finished, admins excepted and logged), for invalid lines/multipliers, and for WSA outside Men/Women.
- `duplicate_tournament(source, name, date)`: categories, points, rounds and WSA flags only; a new Draft owned by the caller; the caller must be able to see the source.
- `find_user_by_email(email)`: exact match, organisers and admins only (scorer assignment). `tournament_scorer_names(tournament)`: names of assigned scorers for the tournament's manager; the profile name, else the player's name (issue #57).
- Assigning a scorer by name (issue #57) needs no function: it searches account players, which organisers and admins already read under RLS. Email is never listed; `find_user_by_email` remains the way to reach someone without a player record.

## Scoring (M4)

Migration `…_m4_scoring.sql`. All functions run as the caller (security invoker) except `tournament_user_names`; the M1 guards (Live-only, void-only, undo rules) apply unchanged.

- `correct_shot(shot, hit)`: voids a live shot and inserts the replacement in one transaction (the new shot is attributed to the caller). Owning organiser and admins only; scorers can only undo the latest shot of a round. Refused outside Live.
- `create_shootoff(category, entries, base_totals)`: the shoot-off, its members and round 1 in one transaction (at least two entries). `add_shootoff_round(shootoff)`: the next round number.
- `tournament_user_names(tournament, ids)`: display names for "who recorded this" and the audit view. Only for people who can score the tournament, and only for ids that are its owner, scorers or appear as actors in its shots, forfeits or audit log.
- The audit view reads `audit_log` directly (RLS: admins and the tournament's manager).
- Shoot-offs: all members shoot every round of one shoot-off (a round counts only when everyone finished it). When only some members stay tied, the tied group becomes a new shoot-off with its own base totals.

## Decisions taken in M1 (all approved defaults)

Shots writable only while Live; player visibility as above; players are created at first profile save (M2), not at sign-up; WSA calculation implemented as a pure function in M1; imported shots have no scoring user; `legacy_id` stored as the old number as text; adults linked to an account cannot enter Kids (refused, not silently unlinked).
