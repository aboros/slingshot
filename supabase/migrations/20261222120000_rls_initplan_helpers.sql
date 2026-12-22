-- Follow-up to players_select_initplan (issue #42): more policies called
-- private.* helpers once per row. Two fixes, the visible rows do not change.
--
-- 1. Role-only helpers (is_admin, is_organiser) are wrapped in a scalar
--    sub-select so Postgres evaluates them once per statement (an initplan).
--
-- 2. Tournament visibility. private.can_view_tournament(tournament_id) is
--    SECURITY DEFINER and takes the row, so it ran (status lookup plus manager
--    check, about 4 queries) for every row of entries, shots, forfeits,
--    shootoffs, shootoff_* , categories, rounds and category_points. It is
--    exactly the rule of tournaments_select (not a draft, or admin, or the
--    organiser who owns it), so the policies now ask the tournaments table
--    (which applies tournaments_select) with an IN sub-query. Postgres runs
--    that as one hashed semi join per statement. categories_select is the
--    same rule on categories, so rounds/category_points use it for
--    category_id.
--    Manager checks on a row use "role flag AND tournament_id IN (owned by
--    me)" instead of private.is_tournament_manager(tournament_id).
--
-- Write policies (insert/update/delete with private.can_score and friends)
-- touch one row per request and stay as they are, except for the role wraps.

-- Visibility of tournament children ------------------------------------------

alter policy categories_select on public.categories
  using (tournament_id in (select id from public.tournaments));

alter policy entries_select on public.entries
  using (tournament_id in (select id from public.tournaments));

alter policy shots_select on public.shots
  using (tournament_id in (select id from public.tournaments));

alter policy forfeits_select on public.forfeits
  using (tournament_id in (select id from public.tournaments));

alter policy shootoffs_select on public.shootoffs
  using (tournament_id in (select id from public.tournaments));

alter policy shootoff_entries_select on public.shootoff_entries
  using (tournament_id in (select id from public.tournaments));

alter policy shootoff_rounds_select on public.shootoff_rounds
  using (tournament_id in (select id from public.tournaments));

alter policy shootoff_shots_select on public.shootoff_shots
  using (tournament_id in (select id from public.tournaments));

alter policy rounds_select on public.rounds
  using (category_id in (select id from public.categories));

alter policy category_points_select on public.category_points
  using (category_id in (select id from public.categories));

-- Managers (admin, or organiser who owns the tournament) ------------------------

alter policy audit_log_select on public.audit_log
  using (
    (select private.is_admin())
    or (
      tournament_id is not null
      and (select private.is_organiser())
      and tournament_id in (
        select id from public.tournaments where owner_id = (select auth.uid())
      )
    )
  );

alter policy tournament_scorers_select on public.tournament_scorers
  using (
    (select private.is_admin())
    or user_id = (select auth.uid())
    or (
      (select private.is_organiser())
      and tournament_id in (
        select id from public.tournaments where owner_id = (select auth.uid())
      )
    )
  );

-- Role-only checks ---------------------------------------------------------------

alter policy tournaments_select on public.tournaments
  using (
    status <> 'draft'
    or (select private.is_admin())
    or (owner_id = (select auth.uid()) and (select private.is_organiser()))
  );

alter policy player_private_notes_all on public.player_private_notes
  using ((select private.is_admin()) or (select private.is_organiser()))
  with check ((select private.is_admin()) or (select private.is_organiser()));

alter policy players_insert on public.players
  with check (
    (((select private.is_admin()) or (select private.is_organiser())) and user_id is null)
    or (user_id = (select auth.uid()) and not is_child)
  );

alter policy players_update_admin on public.players
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

alter policy players_update_organiser on public.players
  using ((select private.is_organiser()) and user_id is null)
  with check ((select private.is_organiser()) and user_id is null);

alter policy players_delete_admin on public.players
  using ((select private.is_admin()));

alter policy profiles_select_admin on public.profiles
  using ((select private.is_admin()));

alter policy profiles_update_admin on public.profiles
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- "ALL" write policies also apply to SELECT (policies are OR-ed), so their
-- per-row manager checks ran on every read of these tables, even for people
-- who are not managers. Same manager rule as above, evaluated once.

alter policy categories_write on public.categories
  using (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and tournament_id in (
        select id from public.tournaments where owner_id = (select auth.uid())
      )
    )
  )
  with check (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and tournament_id in (
        select id from public.tournaments where owner_id = (select auth.uid())
      )
    )
  );

alter policy rounds_write on public.rounds
  using (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and category_id in (
        select c.id from public.categories c
        where c.tournament_id in (
          select id from public.tournaments where owner_id = (select auth.uid())
        )
      )
    )
  )
  with check (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and category_id in (
        select c.id from public.categories c
        where c.tournament_id in (
          select id from public.tournaments where owner_id = (select auth.uid())
        )
      )
    )
  );

alter policy category_points_write on public.category_points
  using (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and category_id in (
        select c.id from public.categories c
        where c.tournament_id in (
          select id from public.tournaments where owner_id = (select auth.uid())
        )
      )
    )
  )
  with check (
    (select private.is_admin())
    or (
      (select private.is_organiser())
      and category_id in (
        select c.id from public.categories c
        where c.tournament_id in (
          select id from public.tournaments where owner_id = (select auth.uid())
        )
      )
    )
  );
