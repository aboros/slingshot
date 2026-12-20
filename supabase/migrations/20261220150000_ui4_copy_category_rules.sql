-- UI-4 (issue #18): copy the rounds and points of one category into another.
--
-- A copy, not a link. SECURITY INVOKER like set_category_rules, so RLS and the
-- rules guards (rules locked once the tournament is Live, 100 rounds, no
-- shortening below recorded shots) apply unchanged. The WSA flag is copied only
-- when the target is a generic Men or Women category.

create function public.copy_category_rules(p_from uuid, p_to uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  src public.categories;
  dst public.categories;
  n integer;
  wsa_allowed boolean;
begin
  select * into src from public.categories where id = p_from;
  select * into dst from public.categories where id = p_to;
  if src.id is null or dst.id is null then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;
  if src.tournament_id <> dst.tournament_id then
    raise exception 'copy_other_tournament: categories must belong to the same tournament' using errcode = '23514';
  end if;
  if src.id = dst.id then
    return;
  end if;
  select count(*) into n from public.rounds where category_id = p_from;
  if n < 1 then
    raise exception 'no_rounds: the source category has no rounds' using errcode = '23514';
  end if;
  wsa_allowed := coalesce(dst.kind in ('men', 'women'), false);

  delete from public.rounds where category_id = p_to and round_number > n;
  insert into public.rounds (category_id, round_number, target_line, multiplier, is_wsa)
  select p_to, r.round_number, r.target_line, r.multiplier, r.is_wsa and wsa_allowed
  from public.rounds r where r.category_id = p_from
  on conflict (category_id, round_number) do update
    set target_line = excluded.target_line, multiplier = excluded.multiplier, is_wsa = excluded.is_wsa;

  delete from public.category_points
  where category_id = p_to
    and target_type not in (select target_type from public.category_points where category_id = p_from);
  insert into public.category_points (category_id, target_type, points)
  select p_to, target_type, points from public.category_points where category_id = p_from
  on conflict (category_id, target_type) do update set points = excluded.points;
end;
$$;

-- add_category gains an optional source to copy from, in the same transaction.
drop function public.add_category(uuid, public.generic_category, text);
create function public.add_category(
  p_tournament uuid,
  p_kind public.generic_category default null,
  p_name text default null,
  p_copy_from uuid default null
)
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

  if p_copy_from is not null then
    perform public.copy_category_rules(p_copy_from, cid);
  end if;
  return cid;
end;
$$;

revoke all on function
  public.copy_category_rules(uuid, uuid),
  public.add_category(uuid, public.generic_category, text, uuid)
from public, anon;
grant execute on function
  public.copy_category_rules(uuid, uuid),
  public.add_category(uuid, public.generic_category, text, uuid)
to authenticated;
