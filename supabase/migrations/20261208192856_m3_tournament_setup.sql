-- M3: tournament setup helpers (PRD 5, 8.6, 8.7).
-- Everything here runs as the caller (security invoker) unless stated, so RLS,
-- the rules lock and the sanity caps from M1 apply unchanged.

-- ---------------------------------------------------------------------------
-- Approval request (no separate lifecycle state; PRD 5 has none). The owner
-- flags a Draft as waiting; admins see the list. Leaving Draft clears it.
-- ---------------------------------------------------------------------------

alter table public.tournaments add column approval_requested_at timestamptz;

create function private.tournaments_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from 'draft' then
    new.approval_requested_at := null;
  elsif new.approval_requested_at is distinct from old.approval_requested_at then
    -- Only the owner (or an admin / the system) may toggle the request.
    if not (private.is_admin() or private.is_system() or old.owner_id = auth.uid()) then
      raise exception 'Only the organiser can request approval' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.tournaments_approval_guard() from public;

create trigger tournaments_approval_guard
  before update on public.tournaments
  for each row execute function private.tournaments_approval_guard();

create function public.request_approval(p_tournament uuid, p_requested boolean default true)
returns void
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.tournaments where id = p_tournament and status = 'draft') then
    raise exception 'not_draft: approval can only be requested for a Draft tournament' using errcode = '23514';
  end if;
  if p_requested and not exists (
    select 1 from public.categories c join public.rounds r on r.category_id = c.id
    where c.tournament_id = p_tournament
  ) then
    raise exception 'no_rules: add at least one category with a round before requesting approval' using errcode = '23514';
  end if;
  update public.tournaments
  set approval_requested_at = case when p_requested then now() end
  where id = p_tournament;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Categories and rules
-- ---------------------------------------------------------------------------

-- Add a category with the starting rules: points from the old app, one round
-- of five targets (8, 7, 6, 5, 4 cm) at x1. Generic (men/women/kids) or custom.
create function public.add_category(p_tournament uuid, p_kind public.generic_category default null, p_name text default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  cid uuid;
  pos smallint;
begin
  select coalesce(max(position), -1) + 1 into pos from public.categories where tournament_id = p_tournament;
  insert into public.categories (tournament_id, kind, name, position)
  values (p_tournament, p_kind, nullif(btrim(p_name), ''), pos)
  returning id into cid;

  insert into public.category_points (category_id, target_type, points)
  select cid, t, p from (values
    (3, 15), (4, 10), (5, 8), (6, 6), (7, 4), (8, 2),
    (101, 10), (102, 10), (103, 10), (104, 10), (105, 10), (106, 10)
  ) as d(t, p);

  insert into public.rounds (category_id, round_number, target_line, multiplier, is_wsa)
  values (cid, 1, array[8, 7, 6, 5, 4]::smallint[], 1, false);
  return cid;
end;
$$;

-- Replace a category's points table and rounds in one transaction.
--   p_points: {"3": 15, "4": 10, ...}
--   p_rounds: [{"line": [8,7,6], "multiplier": 1, "is_wsa": false}, ...] (order = round number)
-- Existing rounds are updated in place, extra ones deleted, new ones added.
create function public.set_category_rules(p_category uuid, p_points jsonb, p_rounds jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  n integer := jsonb_array_length(p_rounds);
begin
  if n < 1 then
    raise exception 'no_rounds: a category needs at least one round' using errcode = '23514';
  end if;
  if not exists (select 1 from public.categories where id = p_category) then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;

  delete from public.rounds where category_id = p_category and round_number > n;

  insert into public.rounds (category_id, round_number, target_line, multiplier, is_wsa)
  select p_category, (o.ord)::smallint,
         array(select jsonb_array_elements_text(o.r -> 'line')::smallint),
         coalesce((o.r ->> 'multiplier')::smallint, 1),
         coalesce((o.r ->> 'is_wsa')::boolean, false)
  from jsonb_array_elements(p_rounds) with ordinality as o(r, ord)
  on conflict (category_id, round_number) do update
    set target_line = excluded.target_line, multiplier = excluded.multiplier, is_wsa = excluded.is_wsa;

  delete from public.category_points
  where category_id = p_category and target_type::text not in (select jsonb_object_keys(p_points));
  insert into public.category_points (category_id, target_type, points)
  select p_category, key::smallint, value::integer from jsonb_each_text(p_points)
  on conflict (category_id, target_type) do update set points = excluded.points;
end;
$$;

-- Duplicate a tournament: categories, points, rounds (incl. WSA flags). No
-- entries, scorers or shots. The copy is a new Draft owned by the caller.
create function public.duplicate_tournament(p_source uuid, p_name text, p_date date)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_t uuid;
  c record;
  new_c uuid;
begin
  if not exists (select 1 from public.tournaments where id = p_source) then
    raise exception 'tournament_not_found' using errcode = 'P0002';
  end if;
  insert into public.tournaments (name, event_date, venue, owner_id)
  select p_name, p_date, venue, auth.uid() from public.tournaments where id = p_source
  returning id into new_t;

  for c in select * from public.categories where tournament_id = p_source order by position, id loop
    insert into public.categories (tournament_id, kind, name, position)
    values (new_t, c.kind, c.name, c.position) returning id into new_c;
    insert into public.category_points (category_id, target_type, points)
    select new_c, target_type, points from public.category_points where category_id = c.id;
    insert into public.rounds (category_id, round_number, target_line, multiplier, is_wsa)
    select new_c, round_number, target_line, multiplier, is_wsa from public.rounds where category_id = c.id;
  end loop;
  return new_t;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scorer assignment needs a user id: exact email lookup, organisers and
-- admins only. There is deliberately no way to list users here.
-- ---------------------------------------------------------------------------

create function public.find_user_by_email(p_email text)
returns table (id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_admin() or private.is_organiser()) then
    raise exception 'organiser_only' using errcode = '42501';
  end if;
  return query
  select u.id, pr.display_name
  from auth.users u join public.profiles pr on pr.id = u.id
  where lower(u.email) = lower(btrim(p_email));
end;
$$;

-- Names of scorers for the organiser's screen (profiles are otherwise own-row only).
create function public.tournament_scorer_names(p_tournament uuid)
returns table (user_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_tournament_manager(p_tournament) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select s.user_id, pr.display_name
  from public.tournament_scorers s join public.profiles pr on pr.id = s.user_id
  where s.tournament_id = p_tournament;
end;
$$;

revoke all on function
  public.request_approval(uuid, boolean),
  public.add_category(uuid, public.generic_category, text),
  public.set_category_rules(uuid, jsonb, jsonb),
  public.duplicate_tournament(uuid, text, date),
  public.find_user_by_email(text),
  public.tournament_scorer_names(uuid)
from public, anon;
grant execute on function
  public.request_approval(uuid, boolean),
  public.add_category(uuid, public.generic_category, text),
  public.set_category_rules(uuid, jsonb, jsonb),
  public.duplicate_tournament(uuid, text, date),
  public.find_user_by_email(text),
  public.tournament_scorer_names(uuid)
to authenticated;
