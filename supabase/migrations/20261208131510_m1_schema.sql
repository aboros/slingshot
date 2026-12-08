-- M1: full schema (PRD section 4), constraints and triggers that make the
-- database the source of integrity (PRD section 2, principle 5).
--
-- Conventions
-- * UUID primary keys. Tables the app reads through the Data API live in
--   `public`; helper functions live in `private` (not exposed by the API).
-- * Shots, forfeits and shoot-off shots are append-only: undo/correction sets
--   `voided_at`, rows are never deleted. Totals and ranks are derived.
-- * "System" means a session without an end-user JWT (migrations, the service
--   role used by the importer). `auth.uid()` is null there.
-- * Columns that record *who* did something (created_by, scored_by, voided_by)
--   are plain uuids without foreign keys so that deleting an account can never
--   rewrite or block append-only history.
-- * Sanity caps (PRD 8.6 asks for them to be documented): 100 targets per
--   round, 100 rounds per category, 20 categories per tournament, 2000 entries
--   per tournament. They only protect the database from abuse; the design
--   targets are far lower.

create schema if not exists private;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.tournament_status as enum ('draft', 'open', 'live', 'finished');
create type public.generic_category as enum ('men', 'women', 'kids');

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Role helpers. SECURITY DEFINER so policies can use them without recursion.
create function private.is_system()
returns boolean
language sql
stable
set search_path = ''
as $$ select auth.uid() is null $$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create function private.is_organiser()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_organiser from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------

create table public.players (
  id uuid primary key default gen_random_uuid(),
  -- Public. For a guest this can be a first name or a nickname (PRD 4.1, 7).
  display_name text not null
    constraint players_display_name_length check (char_length(btrim(display_name)) between 1 and 100),
  country text
    constraint players_country_iso2 check (country ~ '^[A-Z]{2}$'),
  user_id uuid unique references auth.users (id) on delete set null,
  legacy_id text unique,
  is_child boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- PRD 4.1: a child can never be linked to an account.
  constraint players_child_no_account check (not (is_child and user_id is not null))
);

comment on table public.players is
  'Platform-wide shooter record. Guests have no user_id. Children are guests only (is_child).';
comment on column public.players.legacy_id is 'Old app player id, set by the importer.';

create trigger players_updated_at
  before update on public.players
  for each row execute function private.set_updated_at();

-- Organisers/admins only. Kept in its own table so no column-level hiding is
-- needed: it is never part of any public read.
create table public.player_private_notes (
  player_id uuid primary key references public.players (id) on delete cascade,
  note text not null constraint player_private_notes_length check (char_length(note) between 1 and 1000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

comment on table public.player_private_notes is
  'Private note about a player (PRD 4.1, A16). Readable only by organisers and admins.';

create function private.players_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Only an admin (or the system) can clear is_child, change the account
    -- link, or change the legacy id.
    if old.is_child and not new.is_child and not (private.is_admin() or private.is_system()) then
      raise exception 'Only an admin can clear is_child' using errcode = '42501';
    end if;
    if new.user_id is distinct from old.user_id and not (private.is_admin() or private.is_system()) then
      raise exception 'Only an admin can change the account link' using errcode = '42501';
    end if;
    if new.legacy_id is distinct from old.legacy_id and not (private.is_admin() or private.is_system()) then
      raise exception 'Only an admin can change legacy_id' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger players_guard
  before update on public.players
  for each row execute function private.players_guard();

-- ---------------------------------------------------------------------------
-- Tournaments, categories, rounds, points
-- ---------------------------------------------------------------------------

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint tournaments_name_length check (char_length(btrim(name)) between 1 and 200),
  event_date date not null,
  venue text constraint tournaments_venue_length check (char_length(venue) <= 200),
  owner_id uuid not null references auth.users (id) on delete restrict,
  status public.tournament_status not null default 'draft',
  legacy_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.tournaments.legacy_key is 'Identifies an imported tournament so the importer is idempotent.';

create trigger tournaments_updated_at
  before update on public.tournaments
  for each row execute function private.set_updated_at();

-- Visibility and permission helpers that depend on tournaments.
create function private.tournament_status(t uuid)
returns public.tournament_status
language sql
stable
security definer
set search_path = ''
as $$ select status from public.tournaments where id = t $$;

create function private.is_tournament_manager(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin()
    or (
      private.is_organiser()
      and exists (select 1 from public.tournaments x where x.id = t and x.owner_id = auth.uid())
    )
$$;

create function private.can_view_tournament(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.tournament_status(t) <> 'draft' or private.is_tournament_manager(t)
$$;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  -- Exactly one of kind (generic, translated) and name (custom, free text).
  kind public.generic_category,
  name text,
  position smallint not null default 0,
  constraint categories_kind_xor_name check (
    (kind is not null and name is null)
    or (kind is null and name is not null and char_length(btrim(name)) between 1 and 100)
  ),
  -- A generic category at most once per tournament (nulls are distinct, so
  -- custom categories are unlimited).
  constraint categories_generic_once unique (tournament_id, kind),
  -- Target of composite foreign keys that keep tournament_id consistent.
  constraint categories_id_tournament_key unique (id, tournament_id)
);

create table public.rounds (
  category_id uuid not null references public.categories (id) on delete cascade,
  round_number smallint not null constraint rounds_number_positive check (round_number >= 1),
  -- Ordered target types: sizes 3..8 (cm) and specials 101..106 (S1..S6).
  target_line smallint[] not null,
  multiplier smallint not null default 1 constraint rounds_multiplier_range check (multiplier in (1, 2, 3)),
  -- Only allowed in generic men/women categories (enforced by trigger).
  is_wsa boolean not null default false,
  primary key (category_id, round_number),
  constraint rounds_target_line_valid check (
    cardinality(target_line) between 1 and 100
    and target_line <@ array[3, 4, 5, 6, 7, 8, 101, 102, 103, 104, 105, 106]::smallint[]
  )
);

create table public.category_points (
  category_id uuid not null references public.categories (id) on delete cascade,
  target_type smallint not null
    constraint category_points_type_valid check (target_type in (3, 4, 5, 6, 7, 8, 101, 102, 103, 104, 105, 106)),
  points integer not null constraint category_points_nonneg check (points >= 0),
  primary key (category_id, target_type)
);

create table public.tournament_scorers (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  assigned_by uuid,
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

-- Assigned scorer, or manager (an organiser scores their own tournaments
-- without an assignment, PRD 6).
create function private.can_score(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_tournament_manager(t)
    or exists (
      select 1 from public.tournament_scorers s
      where s.tournament_id = t and s.user_id = auth.uid()
    )
$$;

-- ---------------------------------------------------------------------------
-- Entries
-- ---------------------------------------------------------------------------

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  category_id uuid not null,
  player_id uuid not null references public.players (id) on delete restrict,
  created_by uuid,
  created_at timestamptz not null default now(),
  -- tournament_id is denormalised for RLS and realtime filters; this FK keeps
  -- it consistent with the category.
  constraint entries_category_fkey foreign key (category_id, tournament_id)
    references public.categories (id, tournament_id) on delete restrict,
  -- PRD 4.2: at most one entry per (player, category).
  constraint entries_player_category_key unique (player_id, category_id),
  constraint entries_id_tournament_key unique (id, tournament_id)
);

create index entries_tournament_idx on public.entries (tournament_id);
create index entries_player_idx on public.entries (player_id);

-- Public visibility of a player: has an entry in a non-draft tournament.
create function private.player_is_public(p uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.entries e
    join public.tournaments t on t.id = e.tournament_id
    where e.player_id = p and t.status <> 'draft'
  )
$$;

-- Self sign-up: the signed-in user's own (adult) player, Open tournament,
-- not a generic Kids category (PRD 6, 7, 8.7).
create function private.can_self_signup(p_player uuid, p_category uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.players pl, public.categories c
    join public.tournaments t on t.id = c.tournament_id
    where pl.id = p_player
      and pl.user_id = auth.uid()
      and not pl.is_child
      and c.id = p_category
      and c.kind is distinct from 'kids'
      and t.status = 'open'
  )
$$;

-- ---------------------------------------------------------------------------
-- Shots, forfeits, shoot-offs (append-only)
-- ---------------------------------------------------------------------------

create table public.shots (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  entry_id uuid not null,
  round_number smallint not null constraint shots_round_positive check (round_number >= 1),
  position smallint not null constraint shots_position_positive check (position >= 1),
  hit boolean not null,
  scored_by uuid,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  constraint shots_entry_fkey foreign key (entry_id, tournament_id)
    references public.entries (id, tournament_id) on delete restrict
);

-- PRD 4.3: the only conflict protection between parallel scorers.
create unique index shots_one_live_per_slot
  on public.shots (entry_id, round_number, position)
  where voided_at is null;
create index shots_tournament_idx on public.shots (tournament_id);
create index shots_entry_round_idx on public.shots (entry_id, round_number);

create table public.forfeits (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  entry_id uuid not null,
  round_number smallint not null constraint forfeits_round_positive check (round_number >= 1),
  created_by uuid,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  constraint forfeits_entry_fkey foreign key (entry_id, tournament_id)
    references public.entries (id, tournament_id) on delete restrict
);

create unique index forfeits_one_live_per_round
  on public.forfeits (entry_id, round_number)
  where voided_at is null;
create index forfeits_tournament_idx on public.forfeits (tournament_id);

create table public.shootoffs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  category_id uuid not null,
  -- {entry_id: base total} at creation. A shoot-off is valid only while these
  -- still equal the entries' derived base totals (checked by the rules module).
  base_totals jsonb not null constraint shootoffs_base_totals_object check (jsonb_typeof(base_totals) = 'object'),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint shootoffs_category_fkey foreign key (category_id, tournament_id)
    references public.categories (id, tournament_id) on delete restrict,
  constraint shootoffs_id_tournament_key unique (id, tournament_id)
);

create index shootoffs_tournament_idx on public.shootoffs (tournament_id);

create table public.shootoff_entries (
  shootoff_id uuid not null,
  entry_id uuid not null,
  tournament_id uuid not null,
  primary key (shootoff_id, entry_id),
  constraint shootoff_entries_shootoff_fkey foreign key (shootoff_id, tournament_id)
    references public.shootoffs (id, tournament_id) on delete restrict,
  constraint shootoff_entries_entry_fkey foreign key (entry_id, tournament_id)
    references public.entries (id, tournament_id) on delete restrict
);

create table public.shootoff_rounds (
  shootoff_id uuid not null,
  round_number smallint not null constraint shootoff_rounds_positive check (round_number >= 1),
  tournament_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (shootoff_id, round_number),
  constraint shootoff_rounds_shootoff_fkey foreign key (shootoff_id, tournament_id)
    references public.shootoffs (id, tournament_id) on delete restrict
);

create table public.shootoff_shots (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  shootoff_id uuid not null,
  round_number smallint not null,
  entry_id uuid not null,
  position smallint not null constraint shootoff_shots_position_positive check (position >= 1),
  hit boolean not null,
  scored_by uuid,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  constraint shootoff_shots_round_fkey foreign key (shootoff_id, round_number)
    references public.shootoff_rounds (shootoff_id, round_number) on delete restrict,
  constraint shootoff_shots_entry_fkey foreign key (shootoff_id, entry_id)
    references public.shootoff_entries (shootoff_id, entry_id) on delete restrict,
  constraint shootoff_shots_tournament_fkey foreign key (tournament_id)
    references public.tournaments (id) on delete restrict
);

create unique index shootoff_shots_one_live_per_slot
  on public.shootoff_shots (shootoff_id, round_number, entry_id, position)
  where voided_at is null;
create index shootoff_shots_tournament_idx on public.shootoff_shots (tournament_id);

-- ---------------------------------------------------------------------------
-- Audit log (PRD 4.3): who, what, when. Written only by triggers.
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  tournament_id uuid,
  table_name text not null,
  row_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb
);

create index audit_log_tournament_idx on public.audit_log (tournament_id, at);

create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  j jsonb;
  tid uuid;
  rid text;
begin
  j := to_jsonb(case when tg_op = 'DELETE' then old else new end);

  tid := case
    when tg_table_name = 'tournaments' then (j ->> 'id')::uuid
    when tg_table_name in ('rounds', 'category_points') then
      (select c.tournament_id from public.categories c where c.id = (j ->> 'category_id')::uuid)
    when j ? 'tournament_id' then (j ->> 'tournament_id')::uuid
    else null
  end;

  rid := coalesce(j ->> 'id', j ->> 'player_id', concat_ws(':', j ->> 'category_id', j ->> 'round_number', j ->> 'tournament_id', j ->> 'user_id'));

  -- Profiles are audited for role changes only: skip the row created at
  -- sign-up and updates that did not touch the flags. (jsonb comparison: the
  -- profile columns do not exist on other tables' rows.)
  if tg_table_name = 'profiles' then
    if tg_op = 'INSERT' then
      return null;
    end if;
    if tg_op = 'UPDATE'
       and to_jsonb(old) -> 'is_admin' = to_jsonb(new) -> 'is_admin'
       and to_jsonb(old) -> 'is_organiser' = to_jsonb(new) -> 'is_organiser' then
      return null;
    end if;
  end if;

  insert into public.audit_log (actor, tournament_id, table_name, row_id, action, old_data, new_data)
  values (
    auth.uid(),
    tid,
    tg_table_name,
    rid,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'tournaments', 'categories', 'rounds', 'category_points',
    'tournament_scorers', 'entries', 'shots', 'forfeits',
    'shootoffs', 'shootoff_entries', 'shootoff_rounds', 'shootoff_shots'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function private.audit_row()',
      'audit_' || t, t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tournament lifecycle (PRD 5)
-- ---------------------------------------------------------------------------

create function private.tournaments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_admin boolean := private.is_admin();
  actor_system boolean := private.is_system();
  actor_manager boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A tournament must be created as draft' using errcode = '23514';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Only draft tournaments can be deleted' using errcode = '23514';
    end if;
    return old;
  end if;

  -- UPDATE
  if new.owner_id is distinct from old.owner_id and not (actor_admin or actor_system) then
    raise exception 'Only an admin can change the owner' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    actor_manager := actor_admin or actor_system or private.is_tournament_manager(old.id);

    if old.status = 'draft' and new.status = 'open' then
      -- Approval: admin only.
      if not (actor_admin or actor_system) then
        raise exception 'Only an admin can approve a tournament' using errcode = '42501';
      end if;
    elsif old.status = 'open' and new.status = 'live' then
      -- The explicit Start action: organiser (owner) or admin.
      if not actor_manager then
        raise exception 'Only the organiser or an admin can start a tournament' using errcode = '42501';
      end if;
    elsif old.status = 'live' and new.status = 'finished' then
      if not actor_manager then
        raise exception 'Only the organiser or an admin can finish a tournament' using errcode = '42501';
      end if;
    elsif old.status = 'finished' and new.status = 'live' then
      -- Reopen for corrections: admin only. Entries stay locked.
      if not (actor_admin or actor_system) then
        raise exception 'Only an admin can reopen a tournament' using errcode = '42501';
      end if;
    elsif old.status = 'live' and new.status = 'open' then
      -- Undo a mistaken Start: admin only, and only while nothing was recorded.
      if not (actor_admin or actor_system) then
        raise exception 'Only an admin can undo Start' using errcode = '42501';
      end if;
      if exists (select 1 from public.shots where tournament_id = old.id)
         or exists (select 1 from public.forfeits where tournament_id = old.id)
         or exists (select 1 from public.shootoff_shots where tournament_id = old.id) then
        raise exception 'Start cannot be undone once shots have been recorded' using errcode = '23514';
      end if;
    else
      raise exception 'Invalid status change % -> %', old.status, new.status using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger tournaments_guard
  before insert or update or delete on public.tournaments
  for each row execute function private.tournaments_guard();

-- Rules (categories, rounds, points) are editable in Draft and Open. From Live
-- on, only an admin (or the system) can change them; every change is audited.
create function private.rules_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tid uuid;
  st public.tournament_status;
  r record := case when tg_op = 'DELETE' then old else new end;
begin
  if tg_table_name = 'categories' then
    tid := r.tournament_id;
  else
    select c.tournament_id into tid from public.categories c where c.id = r.category_id;
  end if;

  -- The parent tournament may already be gone (cascade delete of a draft).
  select t.status into st from public.tournaments t where t.id = tid;
  if st is null then
    return r;
  end if;

  if st in ('live', 'finished') and not (private.is_admin() or private.is_system()) then
    raise exception 'Rules are locked once the tournament is live' using errcode = '42501';
  end if;
  return r;
end;
$$;

create trigger categories_rules_lock
  before insert or update or delete on public.categories
  for each row execute function private.rules_lock();
create trigger rounds_rules_lock
  before insert or update or delete on public.rounds
  for each row execute function private.rules_lock();
create trigger category_points_rules_lock
  before insert or update or delete on public.category_points
  for each row execute function private.rules_lock();

-- Sanity caps and WSA rule for rounds.
create function private.rounds_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.generic_category;
  is_custom boolean;
  n integer;
begin
  select c.kind, c.kind is null into k, is_custom
  from public.categories c where c.id = coalesce(new.category_id, old.category_id);

  if tg_op in ('INSERT', 'UPDATE') then
    -- WSA flag only in generic men/women categories (PRD 4.2, 8.10).
    if new.is_wsa and (is_custom or k = 'kids') then
      raise exception 'The WSA flag is only available in Men and Women categories' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'INSERT' then
    select count(*) into n from public.rounds where category_id = new.category_id;
    if n >= 100 then
      raise exception 'A category can have at most 100 rounds' using errcode = '23514';
    end if;
  end if;

  -- Never orphan recorded shots: no deleting a round, or shortening its line
  -- below a recorded position, while shots exist (including voided ones).
  if tg_op = 'DELETE' then
    if exists (
      select 1 from public.shots s join public.entries e on e.id = s.entry_id
      where e.category_id = old.category_id and s.round_number = old.round_number
    ) then
      raise exception 'Cannot delete a round that has recorded shots' using errcode = '23503';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and (
    new.round_number is distinct from old.round_number
    or cardinality(new.target_line) < cardinality(old.target_line)
  ) then
    if exists (
      select 1 from public.shots s join public.entries e on e.id = s.entry_id
      where e.category_id = old.category_id and s.round_number = old.round_number
        and (new.round_number is distinct from old.round_number or s.position > cardinality(new.target_line))
    ) then
      raise exception 'Cannot change a round in a way that orphans recorded shots' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

create trigger rounds_guard
  before insert or update or delete on public.rounds
  for each row execute function private.rounds_guard();

create function private.categories_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if tg_op = 'INSERT' then
    select count(*) into n from public.categories where tournament_id = new.tournament_id;
    if n >= 20 then
      raise exception 'A tournament can have at most 20 categories' using errcode = '23514';
    end if;
  elsif tg_op = 'UPDATE' then
    if (new.kind is distinct from old.kind or new.tournament_id is distinct from old.tournament_id)
       and exists (select 1 from public.entries where category_id = old.id) then
      raise exception 'Cannot change the kind of a category that has entries' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

create trigger categories_guard
  before insert or update on public.categories
  for each row execute function private.categories_guard();

-- ---------------------------------------------------------------------------
-- Entries guard (PRD 5, 7, 8.7)
-- ---------------------------------------------------------------------------

create function private.entries_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.tournament_status;
  k public.generic_category;
  linked uuid;
  n integer;
begin
  if tg_op = 'UPDATE' then
    -- Entries are immutable except for being re-pointed to another player
    -- (merge/claim, M2). That is allowed in any status; the unique
    -- (player, category) constraint still applies.
    if new.id is distinct from old.id
       or new.tournament_id is distinct from old.tournament_id
       or new.category_id is distinct from old.category_id
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at then
      raise exception 'Entries cannot be modified' using errcode = '42501';
    end if;
    return new;
  end if;

  select t.status into st from public.tournaments t
  where t.id = coalesce(new.tournament_id, old.tournament_id);

  -- Enforced for everybody, including admins and the system: nobody can add
  -- or remove entries once the tournament is Live (PRD 5, 8.7).
  if st is distinct from 'draft' and st is distinct from 'open' then
    raise exception 'entries_locked: entries cannot be added or removed once the tournament is live' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  select count(*) into n from public.entries where tournament_id = new.tournament_id;
  if n >= 2000 then
    raise exception 'A tournament can have at most 2000 entries' using errcode = '23514';
  end if;

  select c.kind into k from public.categories c where c.id = new.category_id;
  if k = 'kids' then
    select p.user_id into linked from public.players p where p.id = new.player_id;
    if linked is not null then
      raise exception 'A player linked to an account cannot enter a Kids category' using errcode = '23514';
    end if;
    -- PRD 4.1 (A12): adding a player to a Kids category flags them as a child.
    update public.players set is_child = true where id = new.player_id and not is_child;
  end if;

  return new;
end;
$$;

create trigger entries_guard
  before insert or update or delete on public.entries
  for each row execute function private.entries_guard();

-- ---------------------------------------------------------------------------
-- Shots, forfeits, shoot-off shots: append-only and Live-only
-- ---------------------------------------------------------------------------

create function private.forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are append-only: void instead of deleting', tg_table_name using errcode = '42501';
end;
$$;

create trigger shots_no_delete before delete on public.shots
  for each row execute function private.forbid_delete();
create trigger forfeits_no_delete before delete on public.forfeits
  for each row execute function private.forbid_delete();
create trigger shootoff_shots_no_delete before delete on public.shootoff_shots
  for each row execute function private.forbid_delete();

create function private.shots_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.tournament_status;
  cat uuid;
  line_len integer;
  later boolean;
begin
  select t.status into st from public.tournaments t where t.id = coalesce(new.tournament_id, old.tournament_id);
  if st is distinct from 'live' then
    raise exception 'tournament_not_live: shots can only be recorded while the tournament is live' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.voided_at is not null or new.voided_by is not null then
      raise exception 'Shots cannot be inserted already voided' using errcode = '23514';
    end if;

    select e.category_id into cat from public.entries e where e.id = new.entry_id;
    select cardinality(r.target_line) into line_len
    from public.rounds r where r.category_id = cat and r.round_number = new.round_number;
    if line_len is null then
      raise exception 'round_not_found: this category has no round %', new.round_number using errcode = '23503';
    end if;
    if new.position > line_len then
      raise exception 'position_out_of_range: round % has % targets', new.round_number, line_len using errcode = '23514';
    end if;

    -- A forfeited round has no shots (PRD 4.3).
    if exists (
      select 1 from public.forfeits f
      where f.entry_id = new.entry_id and f.round_number = new.round_number and f.voided_at is null
    ) then
      raise exception 'round_forfeited: this round is forfeited' using errcode = '23514';
    end if;

    -- The scoring user is always the caller; only the system may set it.
    if auth.uid() is not null then
      new.scored_by := auth.uid();
    end if;
    return new;
  end if;

  -- UPDATE: the only allowed change is voiding a live shot.
  if old.voided_at is not null then
    raise exception 'A voided shot cannot be changed' using errcode = '42501';
  end if;
  if new.voided_at is null
     or new.id is distinct from old.id
     or new.tournament_id is distinct from old.tournament_id
     or new.entry_id is distinct from old.entry_id
     or new.round_number is distinct from old.round_number
     or new.position is distinct from old.position
     or new.hit is distinct from old.hit
     or new.scored_by is distinct from old.scored_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Shots are append-only: the only allowed change is voiding' using errcode = '42501';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();

  -- Scorers can only undo the latest shot of a slot. Organisers (own
  -- tournaments) and admins can correct any shot (PRD 8.2, 8.3).
  if not (private.is_tournament_manager(old.tournament_id) or private.is_system()) then
    select exists (
      select 1 from public.shots s
      where s.entry_id = old.entry_id and s.round_number = old.round_number
        and s.voided_at is null and s.position > old.position
    ) into later;
    if later then
      raise exception 'Only the latest shot of a round can be undone' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger shots_guard
  before insert or update on public.shots
  for each row execute function private.shots_guard();

create function private.forfeits_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.tournament_status;
  cat uuid;
begin
  select t.status into st from public.tournaments t where t.id = coalesce(new.tournament_id, old.tournament_id);
  if st is distinct from 'live' then
    raise exception 'tournament_not_live: forfeits can only be recorded while the tournament is live' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.voided_at is not null or new.voided_by is not null then
      raise exception 'Forfeits cannot be inserted already voided' using errcode = '23514';
    end if;
    select e.category_id into cat from public.entries e where e.id = new.entry_id;
    if not exists (select 1 from public.rounds r where r.category_id = cat and r.round_number = new.round_number) then
      raise exception 'round_not_found: this category has no round %', new.round_number using errcode = '23503';
    end if;
    if exists (
      select 1 from public.shots s
      where s.entry_id = new.entry_id and s.round_number = new.round_number and s.voided_at is null
    ) then
      raise exception 'round_has_shots: a round with shots cannot be forfeited' using errcode = '23514';
    end if;
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    return new;
  end if;

  if old.voided_at is not null then
    raise exception 'A voided forfeit cannot be changed' using errcode = '42501';
  end if;
  if new.voided_at is null
     or new.id is distinct from old.id
     or new.tournament_id is distinct from old.tournament_id
     or new.entry_id is distinct from old.entry_id
     or new.round_number is distinct from old.round_number
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Forfeits are append-only: the only allowed change is voiding' using errcode = '42501';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();

  -- A scorer can undo only their own forfeit; managers any.
  if not (private.is_tournament_manager(old.tournament_id) or private.is_system())
     and old.created_by is distinct from auth.uid() then
    raise exception 'Only the person who recorded a forfeit can undo it' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger forfeits_guard
  before insert or update on public.forfeits
  for each row execute function private.forfeits_guard();

-- Shoot-off structure: live only, members from one category.
create function private.shootoffs_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.tournament_status;
  cat uuid;
  ecat uuid;
begin
  select t.status into st from public.tournaments t where t.id = new.tournament_id;
  if st is distinct from 'live' then
    raise exception 'tournament_not_live: shoot-offs can only be recorded while the tournament is live' using errcode = '23514';
  end if;

  if tg_table_name = 'shootoffs' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;

  elsif tg_table_name = 'shootoff_entries' then
    select s.category_id into cat from public.shootoffs s where s.id = new.shootoff_id;
    select e.category_id into ecat from public.entries e where e.id = new.entry_id;
    if cat is distinct from ecat then
      raise exception 'Shoot-off entries must belong to the shoot-off''s category' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger shootoffs_guard
  before insert on public.shootoffs
  for each row execute function private.shootoffs_guard();
create trigger shootoff_entries_guard
  before insert on public.shootoff_entries
  for each row execute function private.shootoffs_guard();
create trigger shootoff_rounds_guard
  before insert on public.shootoff_rounds
  for each row execute function private.shootoffs_guard();

create function private.shootoff_shots_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.tournament_status;
  cat uuid;
  line_len integer;
  later boolean;
begin
  select t.status into st from public.tournaments t where t.id = coalesce(new.tournament_id, old.tournament_id);
  if st is distinct from 'live' then
    raise exception 'tournament_not_live: shots can only be recorded while the tournament is live' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.voided_at is not null or new.voided_by is not null then
      raise exception 'Shots cannot be inserted already voided' using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.shootoffs s where s.id = new.shootoff_id and s.tournament_id = new.tournament_id
    ) then
      raise exception 'Shoot-off does not belong to this tournament' using errcode = '23503';
    end if;

    -- PRD 8.4: shoot-off rounds use the first-round target line of the
    -- category (the lowest round number).
    select e.category_id into cat from public.entries e where e.id = new.entry_id;
    select cardinality(r.target_line) into line_len
    from public.rounds r where r.category_id = cat
    order by r.round_number limit 1;
    if line_len is null or new.position > line_len then
      raise exception 'position_out_of_range: the shoot-off line has % targets', coalesce(line_len, 0) using errcode = '23514';
    end if;

    if auth.uid() is not null then
      new.scored_by := auth.uid();
    end if;
    return new;
  end if;

  if old.voided_at is not null then
    raise exception 'A voided shot cannot be changed' using errcode = '42501';
  end if;
  if new.voided_at is null
     or new.id is distinct from old.id
     or new.tournament_id is distinct from old.tournament_id
     or new.shootoff_id is distinct from old.shootoff_id
     or new.round_number is distinct from old.round_number
     or new.entry_id is distinct from old.entry_id
     or new.position is distinct from old.position
     or new.hit is distinct from old.hit
     or new.scored_by is distinct from old.scored_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Shots are append-only: the only allowed change is voiding' using errcode = '42501';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();

  if not (private.is_tournament_manager(old.tournament_id) or private.is_system()) then
    select exists (
      select 1 from public.shootoff_shots s
      where s.shootoff_id = old.shootoff_id and s.round_number = old.round_number
        and s.entry_id = old.entry_id and s.voided_at is null and s.position > old.position
    ) into later;
    if later then
      raise exception 'Only the latest shot of a round can be undone' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger shootoff_shots_guard
  before insert or update on public.shootoff_shots
  for each row execute function private.shootoff_shots_guard();

-- ---------------------------------------------------------------------------
-- Role changes on profiles: only admins (policy), logged (audit trigger above).
-- Lock helper functions down; they are callable only through policies/triggers.
-- ---------------------------------------------------------------------------

revoke all on function private.set_updated_at() from public;
revoke all on function private.players_guard() from public;
revoke all on function private.tournaments_guard() from public;
revoke all on function private.rules_lock() from public;
revoke all on function private.rounds_guard() from public;
revoke all on function private.categories_guard() from public;
revoke all on function private.entries_guard() from public;
revoke all on function private.forbid_delete() from public;
revoke all on function private.shots_guard() from public;
revoke all on function private.forfeits_guard() from public;
revoke all on function private.shootoffs_guard() from public;
revoke all on function private.shootoff_shots_guard() from public;
revoke all on function private.audit_row() from public;

-- Policy helpers must be callable by the roles that evaluate policies.
grant execute on function
  private.is_system(),
  private.is_admin(),
  private.is_organiser(),
  private.tournament_status(uuid),
  private.is_tournament_manager(uuid),
  private.can_view_tournament(uuid),
  private.can_score(uuid),
  private.player_is_public(uuid),
  private.can_self_signup(uuid, uuid)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime (PRD 8.5): the leaderboard subscribes to shot changes.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.shots, public.forfeits, public.shootoff_shots;
