-- Player search: find a name in any word order, ignoring case and accents.
--
-- `players.search_name` is the display name lowercased, without accents and
-- with punctuation turned into single spaces, kept by the database (generated
-- column), so a search does not run `unaccent` on every row. The same
-- normalisation exists in TypeScript (`normalizeName` in
-- src/lib/name-search.ts); tests keep the two in step.
--
-- `search_players` splits the typed text into words and keeps the players
-- whose search_name contains every word anywhere (substring), in any order.
-- It runs as the caller, so RLS on `players` still decides who sees what.

create extension if not exists unaccent with schema extensions;

-- unaccent() is only STABLE; with an explicit dictionary the result cannot
-- change, so this wrapper is safe to mark IMMUTABLE (needed for a generated
-- column).
create function private.search_text(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, p)),
    '[^[:alnum:]]+', ' ', 'g'))
$$;

alter table public.players
  add column search_name text
  generated always as (private.search_text(display_name)) stored;

create function public.search_players(
  p_query text,
  p_exclude uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  display_name text,
  country text,
  is_child boolean,
  user_id uuid,
  legacy_id text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.display_name, p.country, p.is_child, p.user_id, p.legacy_id
  from public.players p
  where (p_exclude is null or p.id <> p_exclude)
    and not exists (
      select 1
      from unnest(string_to_array(private.search_text(p_query), ' ')) as w
      where w <> '' and strpos(p.search_name, w) = 0
    )
  order by p.display_name, p.id
  limit least(greatest(p_limit, 1), 1000)
  offset greatest(p_offset, 0)
$$;

-- Supabase's default privileges also grant execute to anon: take it away.
revoke all on function public.search_players(text, uuid, integer, integer) from public, anon;
grant execute on function public.search_players(text, uuid, integer, integer) to authenticated;
