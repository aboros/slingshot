-- One-time legacy import (PRD 10). Callable only by the service role: the
-- importer script (scripts/import-legacy/) builds a JSON payload and calls
-- this function, so the whole tournament is imported in ONE transaction
-- (atomic) and re-running it is a no-op (idempotent on tournaments.legacy_key).
--
-- It runs as the invoker (the service role: auth.uid() is null, so every
-- integrity trigger treats it as "system": lifecycle transitions are made
-- legally draft -> open -> live -> finished, audit rows record actor system,
-- imported shots have scored_by null).
--
-- Payload:
--   { legacy_key, name, event_date, venue, owner_id,
--     players:    [{ legacy_id, display_name, country, is_child }],
--     categories: [{ kind, position, points: {type: pts},
--                    rounds: [{ n, line: [type..], multiplier, is_wsa }],
--                    entries: [{ legacy_id, shots: [{ round, position, hit }] }],
--                    shootoffs: [{ entries: [legacy_id..], base: {legacy_id: total},
--                                  rounds: [{ legacy_id: "HM.." }] }] }] }

create function public.import_tournament(payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  tid uuid;
  existing uuid;
  c jsonb;
  e jsonb;
  so jsonb;
  cid uuid;
  eid uuid;
  soid uuid;
  pid uuid;
  rnd record;
  k integer;
  lid text;
  base jsonb;
  n_players_new integer := 0;
  n_players_existing integer := 0;
  n_entries integer := 0;
  n_shots integer := 0;
  n_shootoffs integer := 0;
  n_so_shots integer := 0;
  affected integer;
begin
  select t.id into existing from public.tournaments t where t.legacy_key = payload ->> 'legacy_key';
  if existing is not null then
    return jsonb_build_object('status', 'exists', 'tournament_id', existing);
  end if;

  insert into public.tournaments (name, event_date, venue, owner_id, legacy_key)
  values (payload ->> 'name', (payload ->> 'event_date')::date, payload ->> 'venue',
          (payload ->> 'owner_id')::uuid, payload ->> 'legacy_key')
  returning id into tid;

  -- Players: created once per legacy_id; existing records (possibly renamed
  -- by an admin since) are left untouched.
  for e in select * from jsonb_array_elements(payload -> 'players') loop
    insert into public.players (display_name, country, legacy_id, is_child)
    values (e ->> 'display_name', nullif(e ->> 'country', ''), e ->> 'legacy_id', (e ->> 'is_child')::boolean)
    on conflict (legacy_id) do nothing;
    get diagnostics affected = row_count;
    if affected = 1 then n_players_new := n_players_new + 1; else n_players_existing := n_players_existing + 1; end if;
  end loop;

  for c in select * from jsonb_array_elements(payload -> 'categories') loop
    insert into public.categories (tournament_id, kind, position)
    values (tid, (c ->> 'kind')::public.generic_category, coalesce((c ->> 'position')::smallint, 0))
    returning id into cid;

    insert into public.category_points (category_id, target_type, points)
    select cid, key::smallint, value::integer from jsonb_each_text(c -> 'points');

    insert into public.rounds (category_id, round_number, target_line, multiplier, is_wsa)
    select cid, (r ->> 'n')::smallint,
           array(select jsonb_array_elements_text(r -> 'line')::smallint),
           (r ->> 'multiplier')::smallint, (r ->> 'is_wsa')::boolean
    from jsonb_array_elements(c -> 'rounds') r;

    for e in select * from jsonb_array_elements(c -> 'entries') loop
      select p.id into pid from public.players p where p.legacy_id = e ->> 'legacy_id';
      insert into public.entries (tournament_id, category_id, player_id) values (tid, cid, pid);
      n_entries := n_entries + 1;
    end loop;
  end loop;

  -- Approval and Start, as system (entries are locked from here on).
  update public.tournaments set status = 'open' where id = tid;
  update public.tournaments set status = 'live' where id = tid;

  for c in select * from jsonb_array_elements(payload -> 'categories') loop
    select ca.id into cid from public.categories ca
    where ca.tournament_id = tid and ca.kind = (c ->> 'kind')::public.generic_category;

    for e in select * from jsonb_array_elements(c -> 'entries') loop
      select en.id into eid from public.entries en
      join public.players p on p.id = en.player_id
      where en.category_id = cid and p.legacy_id = e ->> 'legacy_id';

      insert into public.shots (tournament_id, entry_id, round_number, position, hit)
      select tid, eid, (s ->> 'round')::smallint, (s ->> 'position')::smallint, (s ->> 'hit')::boolean
      from jsonb_array_elements(e -> 'shots') s;
      get diagnostics affected = row_count;
      n_shots := n_shots + affected;
    end loop;

    for so in select * from jsonb_array_elements(coalesce(c -> 'shootoffs', '[]'::jsonb)) loop
      -- base_totals are keyed by entry id (not legacy id).
      base := '{}'::jsonb;
      for lid in select jsonb_array_elements_text(so -> 'entries') loop
        select en.id into eid from public.entries en
        join public.players p on p.id = en.player_id
        where en.category_id = cid and p.legacy_id = lid;
        base := base || jsonb_build_object(eid::text, (so -> 'base') -> lid);
      end loop;
      insert into public.shootoffs (tournament_id, category_id, base_totals)
      values (tid, cid, base) returning id into soid;
      n_shootoffs := n_shootoffs + 1;

      insert into public.shootoff_entries (shootoff_id, entry_id, tournament_id)
      select soid, en.id, tid from public.entries en
      join public.players p on p.id = en.player_id
      where en.category_id = cid and p.legacy_id in (select jsonb_array_elements_text(so -> 'entries'));

      k := 0;
      for rnd in select value as r from jsonb_array_elements(so -> 'rounds') loop
        k := k + 1;
        insert into public.shootoff_rounds (shootoff_id, round_number, tournament_id) values (soid, k, tid);
        for lid in select jsonb_object_keys(rnd.r) loop
          select en.id into eid from public.entries en
          join public.players p on p.id = en.player_id
          where en.category_id = cid and p.legacy_id = lid;
          insert into public.shootoff_shots (tournament_id, shootoff_id, round_number, entry_id, position, hit)
          select tid, soid, k, eid, g.i::smallint, substr(rnd.r ->> lid, g.i::integer, 1) = 'H'
          from generate_series(1, char_length(rnd.r ->> lid)) as g(i);
          get diagnostics affected = row_count;
          n_so_shots := n_so_shots + affected;
        end loop;
      end loop;
    end loop;
  end loop;

  update public.tournaments set status = 'finished' where id = tid;

  return jsonb_build_object(
    'status', 'imported', 'tournament_id', tid,
    'players_created', n_players_new, 'players_existing', n_players_existing,
    'entries', n_entries, 'shots', n_shots,
    'shootoffs', n_shootoffs, 'shootoff_shots', n_so_shots
  );
end;
$$;

-- Not callable by anon/authenticated through the API: service role only.
revoke all on function public.import_tournament(jsonb) from public, anon, authenticated;
grant execute on function public.import_tournament(jsonb) to service_role;
