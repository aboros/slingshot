-- M4: scoring helpers (PRD 8.2, 8.3, 8.4). Everything runs as the caller
-- (security invoker) unless stated, so RLS and the append-only guards from M1
-- apply unchanged.

-- ---------------------------------------------------------------------------
-- Correction: void a shot and record the replacement in one transaction.
-- Only managers (the owning organiser, admins) may correct; scorers can only
-- undo the latest shot of a round.
-- ---------------------------------------------------------------------------

create function public.correct_shot(p_shot uuid, p_hit boolean)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  old public.shots;
  new_id uuid;
begin
  select * into old from public.shots where id = p_shot and voided_at is null;
  if not found then
    raise exception 'shot_not_found: the shot does not exist or is already voided' using errcode = '23503';
  end if;
  if not private.is_tournament_manager(old.tournament_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if old.hit = p_hit then
    return old.id;
  end if;
  update public.shots set voided_at = now() where id = p_shot;
  insert into public.shots (tournament_id, entry_id, round_number, position, hit)
  values (old.tournament_id, old.entry_id, old.round_number, old.position, p_hit)
  returning id into new_id;
  return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Shoot-offs: create with members and round 1 atomically; add further rounds.
-- ---------------------------------------------------------------------------

create function public.create_shootoff(p_category uuid, p_entries uuid[], p_base_totals jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  t uuid;
  sid uuid := gen_random_uuid();
  e uuid;
begin
  select c.tournament_id into t from public.categories c where c.id = p_category;
  if t is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_entries), 0) < 2 then
    raise exception 'shootoff_too_small: a shoot-off needs at least two shooters' using errcode = '23514';
  end if;
  insert into public.shootoffs (id, tournament_id, category_id, base_totals)
  values (sid, t, p_category, p_base_totals);
  foreach e in array p_entries loop
    insert into public.shootoff_entries (shootoff_id, entry_id, tournament_id) values (sid, e, t);
  end loop;
  insert into public.shootoff_rounds (shootoff_id, round_number, tournament_id) values (sid, 1, t);
  return sid;
end;
$$;

create function public.add_shootoff_round(p_shootoff uuid)
returns smallint
language plpgsql
set search_path = ''
as $$
declare
  t uuid;
  n smallint;
begin
  select s.tournament_id into t from public.shootoffs s where s.id = p_shootoff;
  if t is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select coalesce(max(r.round_number), 0) + 1 into n
  from public.shootoff_rounds r where r.shootoff_id = p_shootoff;
  insert into public.shootoff_rounds (shootoff_id, round_number, tournament_id) values (p_shootoff, n, t);
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Names for "who recorded this": scorers need them on a duplicate slot,
-- managers in the audit view. Only ids that acted in the tournament (or are
-- its owner or scorers) are resolved, and only for people who can score it.
-- ---------------------------------------------------------------------------

create function public.tournament_user_names(p_tournament uuid, p_ids uuid[])
returns table (user_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_score(p_tournament) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select pr.id, pr.display_name
  from public.profiles pr
  where pr.id = any (p_ids)
    and (
      pr.id in (select t.owner_id from public.tournaments t where t.id = p_tournament)
      or pr.id in (select s.user_id from public.tournament_scorers s where s.tournament_id = p_tournament)
      or pr.id in (select h.scored_by from public.shots h where h.tournament_id = p_tournament)
      or pr.id in (select h.voided_by from public.shots h where h.tournament_id = p_tournament)
      or pr.id in (select f.created_by from public.forfeits f where f.tournament_id = p_tournament)
      or pr.id in (select a.actor from public.audit_log a where a.tournament_id = p_tournament)
    );
end;
$$;

revoke all on function
  public.correct_shot(uuid, boolean),
  public.create_shootoff(uuid, uuid[], jsonb),
  public.add_shootoff_round(uuid),
  public.tournament_user_names(uuid, uuid[])
from public, anon;
grant execute on function
  public.correct_shot(uuid, boolean),
  public.create_shootoff(uuid, uuid[], jsonb),
  public.add_shootoff_round(uuid),
  public.tournament_user_names(uuid, uuid[])
to authenticated;
