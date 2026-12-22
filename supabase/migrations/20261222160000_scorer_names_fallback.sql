-- Scorers can now be picked by player name (issue #57). An account linked by an
-- admin may have no profile name yet: fall back to its player's name, so the
-- assigned list shows the name the organiser just picked.
create or replace function public.tournament_scorer_names(p_tournament uuid)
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
  select s.user_id, coalesce(pr.display_name, pl.display_name)
  from public.tournament_scorers s
  join public.profiles pr on pr.id = s.user_id
  left join public.players pl on pl.user_id = s.user_id
  where s.tournament_id = p_tournament
  order by 2, 1;
end;
$$;
