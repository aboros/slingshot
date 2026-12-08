-- M1: grants and Row Level Security for every table (PRD sections 6, 7, 11).
--
-- Model: deny by default. The Data API roles (anon, authenticated) get no
-- privileges at all unless granted below, and every table has RLS enabled with
-- explicit per-role policies. Triggers in the previous migration enforce the
-- integrity rules that must hold for every actor (including admins and the
-- service role), so RLS here only decides *who may attempt* an operation.

-- New tables do not get Data API access by default; each migration must grant.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;

alter table public.profiles enable row level security;
alter table public.players enable row level security;
alter table public.player_private_notes enable row level security;
alter table public.tournaments enable row level security;
alter table public.categories enable row level security;
alter table public.rounds enable row level security;
alter table public.category_points enable row level security;
alter table public.tournament_scorers enable row level security;
alter table public.entries enable row level security;
alter table public.shots enable row level security;
alter table public.forfeits enable row level security;
alter table public.shootoffs enable row level security;
alter table public.shootoff_entries enable row level security;
alter table public.shootoff_rounds enable row level security;
alter table public.shootoff_shots enable row level security;
alter table public.audit_log enable row level security;

-- Who recorded a row defaults to the caller.
alter table public.players alter column created_by set default auth.uid();
alter table public.entries alter column created_by set default auth.uid();
alter table public.tournament_scorers alter column assigned_by set default auth.uid();
alter table public.player_private_notes alter column updated_by set default auth.uid();

-- ---------------------------------------------------------------------------
-- Extra policy helpers
-- ---------------------------------------------------------------------------

create function private.can_view_category(c uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.can_view_tournament(x.tournament_id) from public.categories x where x.id = c),
    false
  )
$$;

create function private.is_category_manager(c uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.is_tournament_manager(x.tournament_id) from public.categories x where x.id = c),
    false
  )
$$;

create function private.owns_player(p uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.players x where x.id = p and x.user_id = auth.uid())
$$;

grant execute on function
  private.can_view_category(uuid),
  private.is_category_manager(uuid),
  private.owns_player(uuid)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles: own row readable; admins read all and change the role flags.
-- (profiles_select_own already exists from M0.)
-- ---------------------------------------------------------------------------

grant select on public.profiles to authenticated;
grant update (is_admin, is_organiser) on public.profiles to authenticated;

create policy profiles_select_admin
  on public.profiles for select to authenticated
  using (private.is_admin());

create policy profiles_update_admin
  on public.profiles for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- ---------------------------------------------------------------------------
-- players: public only through a non-draft tournament entry (or own record);
-- organisers and admins see all. Guests are created by organisers/admins.
-- ---------------------------------------------------------------------------

grant select on public.players to anon, authenticated;
grant insert, update, delete on public.players to authenticated;

create policy players_select
  on public.players for select to anon, authenticated
  using (
    private.is_admin()
    or private.is_organiser()
    or user_id = (select auth.uid())
    or private.player_is_public(id)
  );

create policy players_insert
  on public.players for insert to authenticated
  with check (
    ((private.is_admin() or private.is_organiser()) and user_id is null)
    or (user_id = (select auth.uid()) and not is_child)
  );

create policy players_update_admin
  on public.players for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy players_update_organiser
  on public.players for update to authenticated
  using (private.is_organiser() and user_id is null)
  with check (private.is_organiser() and user_id is null);

create policy players_update_self
  on public.players for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not is_child);

-- Deleting a player with entries is refused by the entries foreign key.
create policy players_delete_admin
  on public.players for delete to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------------
-- player_private_notes: organisers and admins only, never public.
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.player_private_notes to authenticated;

create policy player_private_notes_all
  on public.player_private_notes for all to authenticated
  using (private.is_admin() or private.is_organiser())
  with check (private.is_admin() or private.is_organiser());

-- ---------------------------------------------------------------------------
-- tournaments
-- ---------------------------------------------------------------------------

grant select on public.tournaments to anon, authenticated;
grant insert, update, delete on public.tournaments to authenticated;

-- Written against the row's own columns (not private.can_view_tournament)
-- so that INSERT ... RETURNING sees the row it just created.
create policy tournaments_select
  on public.tournaments for select to anon, authenticated
  using (
    status <> 'draft'
    or private.is_admin()
    or (owner_id = (select auth.uid()) and private.is_organiser())
  );

create policy tournaments_insert
  on public.tournaments for insert to authenticated
  with check (
    (private.is_admin() or private.is_organiser())
    and owner_id = (select auth.uid())
    and status = 'draft'
  );

-- Status transitions and owner changes are checked by the tournaments_guard
-- trigger; this only decides who may attempt an update.
create policy tournaments_update
  on public.tournaments for update to authenticated
  using (private.is_tournament_manager(id))
  with check (private.is_admin() or (private.is_organiser() and owner_id = (select auth.uid())));

create policy tournaments_delete
  on public.tournaments for delete to authenticated
  using (private.is_tournament_manager(id));

-- ---------------------------------------------------------------------------
-- categories, rounds, category_points (the rules). Locked from Live on by the
-- rules_lock trigger (admins excepted); changes are audit-logged.
-- ---------------------------------------------------------------------------

grant select on public.categories, public.rounds, public.category_points to anon, authenticated;
grant insert, update, delete on public.categories, public.rounds, public.category_points to authenticated;

create policy categories_select
  on public.categories for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));

create policy categories_write
  on public.categories for all to authenticated
  using (private.is_tournament_manager(tournament_id))
  with check (private.is_tournament_manager(tournament_id));

create policy rounds_select
  on public.rounds for select to anon, authenticated
  using (private.can_view_category(category_id));

create policy rounds_write
  on public.rounds for all to authenticated
  using (private.is_category_manager(category_id))
  with check (private.is_category_manager(category_id));

create policy category_points_select
  on public.category_points for select to anon, authenticated
  using (private.can_view_category(category_id));

create policy category_points_write
  on public.category_points for all to authenticated
  using (private.is_category_manager(category_id))
  with check (private.is_category_manager(category_id));

-- ---------------------------------------------------------------------------
-- tournament_scorers: an assignment, not a global role (PRD 4.2).
-- ---------------------------------------------------------------------------

grant select, insert, delete on public.tournament_scorers to authenticated;

create policy tournament_scorers_select
  on public.tournament_scorers for select to authenticated
  using (private.is_tournament_manager(tournament_id) or user_id = (select auth.uid()));

create policy tournament_scorers_insert
  on public.tournament_scorers for insert to authenticated
  with check (private.is_tournament_manager(tournament_id));

create policy tournament_scorers_delete
  on public.tournament_scorers for delete to authenticated
  using (private.is_tournament_manager(tournament_id));

-- ---------------------------------------------------------------------------
-- entries: public read via non-draft tournaments. Organisers/admins add and
-- remove; a shooter signs up / withdraws their own adult player (Open only,
-- never Kids). "No entries once Live" is the entries_guard trigger.
-- ---------------------------------------------------------------------------

grant select on public.entries to anon, authenticated;
grant insert, delete on public.entries to authenticated;

create policy entries_select
  on public.entries for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));

create policy entries_insert
  on public.entries for insert to authenticated
  with check (
    private.is_tournament_manager(tournament_id)
    or private.can_self_signup(player_id, category_id)
  );

create policy entries_delete
  on public.entries for delete to authenticated
  using (
    private.is_tournament_manager(tournament_id)
    or private.owns_player(player_id)
  );

-- ---------------------------------------------------------------------------
-- shots, forfeits, shoot-offs: public read (the leaderboard is anonymous and
-- subscribes via Realtime); writes by assigned scorers, the owning organiser
-- and admins. Live-only, append-only and slot rules are triggers.
-- ---------------------------------------------------------------------------

grant select on
  public.shots, public.forfeits, public.shootoffs, public.shootoff_entries,
  public.shootoff_rounds, public.shootoff_shots
to anon, authenticated;

grant insert on public.shots, public.forfeits, public.shootoff_shots to authenticated;
grant update (voided_at, voided_by) on public.shots, public.forfeits, public.shootoff_shots to authenticated;
grant insert on public.shootoffs, public.shootoff_entries, public.shootoff_rounds to authenticated;

create policy shots_select
  on public.shots for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy shots_insert
  on public.shots for insert to authenticated
  with check (private.can_score(tournament_id));
create policy shots_void
  on public.shots for update to authenticated
  using (private.can_score(tournament_id))
  with check (private.can_score(tournament_id));

create policy forfeits_select
  on public.forfeits for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy forfeits_insert
  on public.forfeits for insert to authenticated
  with check (private.can_score(tournament_id));
create policy forfeits_void
  on public.forfeits for update to authenticated
  using (private.can_score(tournament_id))
  with check (private.can_score(tournament_id));

create policy shootoffs_select
  on public.shootoffs for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy shootoffs_insert
  on public.shootoffs for insert to authenticated
  with check (private.can_score(tournament_id));

create policy shootoff_entries_select
  on public.shootoff_entries for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy shootoff_entries_insert
  on public.shootoff_entries for insert to authenticated
  with check (private.can_score(tournament_id));

create policy shootoff_rounds_select
  on public.shootoff_rounds for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy shootoff_rounds_insert
  on public.shootoff_rounds for insert to authenticated
  with check (private.can_score(tournament_id));

create policy shootoff_shots_select
  on public.shootoff_shots for select to anon, authenticated
  using (private.can_view_tournament(tournament_id));
create policy shootoff_shots_insert
  on public.shootoff_shots for insert to authenticated
  with check (private.can_score(tournament_id));
create policy shootoff_shots_void
  on public.shootoff_shots for update to authenticated
  using (private.can_score(tournament_id))
  with check (private.can_score(tournament_id));

-- ---------------------------------------------------------------------------
-- audit_log: read-only for admins and the tournament's organiser. Written
-- only by SECURITY DEFINER triggers.
-- ---------------------------------------------------------------------------

grant select on public.audit_log to authenticated;

create policy audit_log_select
  on public.audit_log for select to authenticated
  using (
    private.is_admin()
    or (tournament_id is not null and private.is_tournament_manager(tournament_id))
  );
