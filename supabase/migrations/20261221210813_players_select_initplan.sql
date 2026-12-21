-- players_select ran private.is_admin() and private.is_organiser() once per
-- row. For an organiser reading the whole table (the Add user list) that made
-- every request cost about 300 ms at 18,000 players. Wrapping the calls in a
-- scalar sub-select makes Postgres evaluate them once per statement (an
-- "initplan"), and the OR short-circuits for admins and organisers. Same
-- rule, same result, about 50 times faster. private.player_is_public(id)
-- still depends on the row and stays as it was.

alter policy players_select on public.players
  using (
    (select private.is_admin())
    or (select private.is_organiser())
    or user_id = (select auth.uid())
    or private.player_is_public(id)
  );
