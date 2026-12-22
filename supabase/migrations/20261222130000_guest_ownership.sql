-- Guest ownership (issue #47).
--
-- A guest is "owned" by the organiser or admin who first created it. Ownership
-- drives who can pick a guest, who can edit it and who can remove it:
--   * an organiser picks account players, their own guests and guests that are
--     already entered in a tournament they organise; admins pick everyone;
--   * the owner and admins edit a guest (name, country); anyone else who can
--     see it only reads it;
--   * only an admin changes the owner (transfer_guest_owner);
--   * the owner or an admin removes a guest while it has no entries;
--   * only organisers and admins own; accounts and children never own anything
--     for themselves (a child guest has an owner, but never an account).
-- Reading a player stays public through a non-draft tournament entry (the name
-- is on public results anyway); ownership never widens visibility.
-- `owner_id` is a plain uuid like the other who-did-it columns (no foreign key).

alter table public.players add column owner_id uuid;

comment on column public.players.owner_id is
  'Organiser or admin who owns this guest (edit, remove, My guests). Null for accounts and for imported guests with no known creator. Changed only by transfer_guest_owner (and cleared when an account is linked).';

create index players_owner_idx on public.players (owner_id) where owner_id is not null;

-- An account holder has no owner.
alter table public.players
  add constraint players_owner_guest_only check (owner_id is null or user_id is null);

-- ---------------------------------------------------------------------------
-- Backfill: the creating user where known (created_by, else the audit log's
-- "player created" row), if that user is an organiser or admin. No audit rows
-- and no updated_at changes for this one-off.
-- ---------------------------------------------------------------------------

alter table public.players disable trigger audit_players;
alter table public.players disable trigger players_updated_at;

with src as (
  select
    p.id,
    coalesce(
      p.created_by,
      (select a.actor
       from public.audit_log a
       where a.table_name = 'players'
         and a.action = 'INSERT'
         and a.row_id = p.id::text
         and a.actor is not null
       order by a.id
       limit 1)
    ) as candidate
  from public.players p
  where p.user_id is null
)
update public.players p
set owner_id = s.candidate
from src s
where p.id = s.id
  and s.candidate is not null
  and exists (
    select 1 from public.profiles pr
    where pr.id = s.candidate and (pr.is_organiser or pr.is_admin)
  );

alter table public.players enable trigger audit_players;
alter table public.players enable trigger players_updated_at;

-- ---------------------------------------------------------------------------
-- Owner guard: a new guest created by an organiser or admin is owned by them
-- (whatever the client sent); account players have no owner. Afterwards the
-- owner changes only inside the functions below (they set the flag). Service
-- role and migrations (no auth.uid()) are not restricted.
-- ---------------------------------------------------------------------------

create function private.players_owner_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.owner_id := case
      when new.user_id is null and (private.is_admin() or private.is_organiser())
        then auth.uid()
      else null
    end;
  elsif new.owner_id is distinct from old.owner_id
        and coalesce(current_setting('private.owner_change', true), '') <> 'on' then
    raise exception 'forbidden: the owner changes only through transfer_guest_owner' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger players_owner_guard
  before insert or update on public.players
  for each row execute function private.players_owner_guard();

-- ---------------------------------------------------------------------------
-- Who can pick a player for a tournament (decision 1). Account players are
-- always pickable; a guest only by its owner, by an organiser of a tournament
-- it is already entered in, and by admins. Used by the entries policy; the
-- list functions below inline the same rule so it runs once per statement.
-- ---------------------------------------------------------------------------

create function private.can_pick_player(p uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin()
    or exists (
      select 1
      from public.players x
      where x.id = p
        and (
          x.user_id is not null
          or x.owner_id = auth.uid()
          or exists (
            select 1
            from public.entries e
            join public.tournaments t on t.id = e.tournament_id
            where e.player_id = x.id and t.owner_id = auth.uid()
          )
        )
    )
$$;

revoke all on function private.can_pick_player(uuid) from public, anon;
grant execute on function private.can_pick_player(uuid) to authenticated;

alter policy entries_insert on public.entries
  with check (
    (private.is_tournament_manager(tournament_id) and private.can_pick_player(player_id))
    or private.can_self_signup(player_id, category_id)
  );

-- ---------------------------------------------------------------------------
-- players policies
-- ---------------------------------------------------------------------------

-- An organiser reads account players, own guests and guests entered in their
-- tournaments (an uncorrelated sub-select: evaluated once per statement), plus
-- anything public as before. Admins read all.
alter policy players_select on public.players
  using (
    (select private.is_admin())
    or user_id = (select auth.uid())
    or (
      (select private.is_organiser())
      and (
        user_id is not null
        or owner_id = (select auth.uid())
        or id in (
          select e.player_id
          from public.entries e
          where e.tournament_id in (
            select t.id from public.tournaments t where t.owner_id = (select auth.uid())
          )
        )
      )
    )
    or private.player_is_public(id)
  );

-- Only the owner (besides admins, who have their own policy) edits a guest.
drop policy players_update_organiser on public.players;
create policy players_update_owner
  on public.players for update to authenticated
  using (
    (select private.is_organiser())
    and user_id is null
    and owner_id = (select auth.uid())
  )
  with check (
    (select private.is_organiser())
    and user_id is null
    and owner_id = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Admin: move a guest to another organiser or admin, or give an ownerless
-- guest its first owner. Past entries and results do not change.
create function public.transfer_guest_owner(p_player uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.players;
begin
  if not private.is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  select * into p from public.players where id = p_player for update;
  if p.id is null then
    raise exception 'player_not_found' using errcode = 'P0002';
  end if;
  if p.user_id is not null then
    raise exception 'player_has_account: an account holder has no owner' using errcode = '23514';
  end if;
  if p_new_owner is null or not exists (
    select 1 from public.profiles pr
    where pr.id = p_new_owner and (pr.is_organiser or pr.is_admin)
  ) then
    raise exception 'owner_not_organiser: only organisers and admins can own guests' using errcode = '23514';
  end if;
  perform set_config('private.owner_change', 'on', true);
  update public.players set owner_id = p_new_owner where id = p_player;
  perform set_config('private.owner_change', '', true);
end;
$$;

-- Owner or admin: remove a guest that has no entries.
create function public.remove_guest(p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.players;
begin
  select * into p from public.players where id = p_player for update;
  if p.id is null then
    raise exception 'player_not_found' using errcode = 'P0002';
  end if;
  if not (private.is_admin() or (private.is_organiser() and coalesce(p.owner_id = auth.uid(), false))) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p.user_id is not null then
    raise exception 'player_has_account: an account holder cannot be removed here' using errcode = '23514';
  end if;
  if exists (select 1 from public.entries where player_id = p_player) then
    raise exception 'guest_has_entries: the guest is entered in a tournament; merge it instead' using errcode = '23503';
  end if;
  delete from public.players where id = p_player;
end;
$$;

-- Names of the organisers and admins who own guests (profiles are private).
create function public.guest_owner_names(p_ids uuid[])
returns table (id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_admin() or private.is_organiser()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select pr.id, pr.display_name
  from public.profiles pr
  where pr.id = any (p_ids) and (pr.is_organiser or pr.is_admin);
end;
$$;

-- Admin: all organisers and admins (the choices for a transfer, and the owner
-- names in Admin -> Players).
create function public.list_staff()
returns table (id uuid, display_name text, email text, is_admin boolean, is_organiser boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  return query
  select pr.id, pr.display_name, u.email::text, pr.is_admin, pr.is_organiser
  from public.profiles pr
  join auth.users u on u.id = pr.id
  where pr.is_admin or pr.is_organiser
  order by coalesce(pr.display_name, u.email::text), pr.id;
end;
$$;

-- Linking a guest to an account clears its owner (an account has none).
create or replace function public.admin_link_player(p_player uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.players;
begin
  if not private.is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  select * into p from public.players where id = p_player for update;
  if p.id is null then
    raise exception 'player_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if p.is_child then
    raise exception 'player_is_child: a child cannot be linked to an account' using errcode = '23514';
  end if;
  if p.user_id is not null then
    raise exception 'player_already_linked' using errcode = '23505';
  end if;
  if exists (select 1 from public.players where user_id = p_user) then
    raise exception 'user_already_linked: the user already has a player; merge the guest into it instead' using errcode = '23505';
  end if;
  perform set_config('private.owner_change', 'on', true);
  update public.players set user_id = p_user, owner_id = null where id = p_player;
  perform set_config('private.owner_change', '', true);
end;
$$;

-- The players an organiser can pick (same rule as can_pick_player), as compact
-- rows for the Add player search. Runs as the caller, so RLS applies too.
create function public.pickable_players()
returns table (
  id uuid,
  display_name text,
  country text,
  is_child boolean,
  owner_id uuid,
  is_account boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.display_name, p.country, p.is_child, p.owner_id, p.user_id is not null
  from public.players p
  where (select private.is_admin())
    or (
      (select private.is_organiser())
      and (
        p.user_id is not null
        or p.owner_id = (select auth.uid())
        or p.id in (
          select e.player_id
          from public.entries e
          where e.tournament_id in (
            select t.id from public.tournaments t where t.owner_id = (select auth.uid())
          )
        )
      )
    )
  order by p.id
$$;

-- Entry and tournament counts of guests the caller owns (admins: any). Counts
-- every entry, also in tournaments of other organisers, because that decides
-- whether the guest can be removed.
create function public.guest_entry_counts(p_ids uuid[])
returns table (player_id uuid, entries bigint, tournaments bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_admin() or private.is_organiser()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select e.player_id, count(*), count(distinct e.tournament_id)
  from public.entries e
  join public.players p on p.id = e.player_id
  where e.player_id = any (p_ids)
    and (private.is_admin() or p.owner_id = auth.uid())
  group by e.player_id;
end;
$$;

-- The tournaments a guest is entered in, for its detail screen. A draft of
-- another organiser stays hidden (as everywhere else); only players the caller
-- may pick are answered.
create function public.guest_tournaments(p_player uuid)
returns table (
  tournament_id uuid,
  name text,
  event_date date,
  status public.tournament_status,
  owner_id uuid,
  category text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_admin() or private.is_organiser()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.can_pick_player(p_player) then
    return;
  end if;
  return query
  select t.id, t.name, t.event_date, t.status, t.owner_id,
         coalesce(c.kind::text, c.name)
  from public.entries e
  join public.tournaments t on t.id = e.tournament_id
  join public.categories c on c.id = e.category_id
  where e.player_id = p_player
    and (t.status <> 'draft' or t.owner_id = auth.uid() or private.is_admin())
  order by t.event_date desc, t.name;
end;
$$;

-- search_players gains the owner and a filter ('' all, 'guests', 'noowner'),
-- and respects the pick rule for non-admins.
drop function public.search_players(text, uuid, integer, integer);
create function public.search_players(
  p_query text,
  p_exclude uuid default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_filter text default ''
)
returns table (
  id uuid,
  display_name text,
  country text,
  is_child boolean,
  user_id uuid,
  legacy_id text,
  owner_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.display_name, p.country, p.is_child, p.user_id, p.legacy_id, p.owner_id
  from public.players p
  where (p_exclude is null or p.id <> p_exclude)
    and not exists (
      select 1
      from unnest(string_to_array(private.search_text(p_query), ' ')) as w
      where w <> '' and strpos(p.search_name, w) = 0
    )
    and (p_filter <> 'guests' or p.user_id is null)
    and (p_filter <> 'noowner' or (p.user_id is null and p.owner_id is null))
    and (
      (select private.is_admin())
      or (
        (select private.is_organiser())
        and (
          p.user_id is not null
          or p.owner_id = (select auth.uid())
          or p.id in (
            select e.player_id
            from public.entries e
            where e.tournament_id in (
              select t.id from public.tournaments t where t.owner_id = (select auth.uid())
            )
          )
        )
      )
    )
  order by p.display_name, p.id
  limit least(greatest(p_limit, 1), 1000)
  offset greatest(p_offset, 0)
$$;

revoke all on function
  public.transfer_guest_owner(uuid, uuid),
  public.remove_guest(uuid),
  public.guest_owner_names(uuid[]),
  public.list_staff(),
  public.admin_link_player(uuid, uuid),
  public.pickable_players(),
  public.guest_entry_counts(uuid[]),
  public.guest_tournaments(uuid),
  public.search_players(text, uuid, integer, integer, text)
from public, anon;
grant execute on function
  public.transfer_guest_owner(uuid, uuid),
  public.remove_guest(uuid),
  public.guest_owner_names(uuid[]),
  public.list_staff(),
  public.admin_link_player(uuid, uuid),
  public.pickable_players(),
  public.guest_entry_counts(uuid[]),
  public.guest_tournaments(uuid),
  public.search_players(text, uuid, integer, integer, text)
to authenticated;
