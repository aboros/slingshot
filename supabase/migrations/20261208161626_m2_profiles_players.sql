-- M2: profiles, avatar storage, admin user/player functions (PRD 4.1, 7, 8.8, 8.9).
--
-- Profiles are written only through public.save_profile(), which also creates
-- and keeps in sync the user's player record ("players are created at first
-- profile save"). Admin operations (list users, link, merge) are functions that
-- check private.is_admin() themselves.

-- ---------------------------------------------------------------------------
-- Profile fields
-- ---------------------------------------------------------------------------

-- Pure validator for the links column (a check constraint cannot hold a subquery).
create function private.links_valid(l text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(l) <= 5
    and not exists (select 1 from unnest(l) x where x !~ '^https://[^[:space:]]+$' or char_length(x) > 300)
$$;
grant execute on function private.links_valid(text[]) to public;

alter table public.profiles
  add column display_name text
    constraint profiles_display_name_length check (display_name is null or char_length(btrim(display_name)) between 1 and 100),
  add column country text
    constraint profiles_country_iso2 check (country is null or country ~ '^[A-Z]{2}$'),
  add column bio text
    constraint profiles_bio_length check (bio is null or char_length(bio) <= 500),
  add column links text[] not null default '{}'
    constraint profiles_links_valid check (private.links_valid(links)),
  -- Storage path inside the avatars bucket: '<user id>/<file name>'.
  add column photo_path text
    constraint profiles_photo_path_length check (photo_path is null or char_length(photo_path) <= 200),
  -- Photo, bio and links are public only if the user opts in (PRD 7).
  add column show_photo boolean not null default false,
  add column show_bio boolean not null default false,
  add column show_links boolean not null default false,
  add column updated_at timestamptz not null default now();

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- An admin cannot remove their own admin role (no accidental lock-out). Other
-- admins or the system (SQL) still can.
create function private.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_admin and not new.is_admin and old.id = auth.uid() then
    raise exception 'own_admin_role: admins cannot remove their own admin role' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.profiles_guard() from public;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function private.profiles_guard();

-- Save the caller's own profile (empty strings mean "not set"), creating or updating their player record.
create function public.save_profile(
  p_display_name text,
  p_country text,
  p_bio text,
  p_links text[],
  p_photo_path text,
  p_show_photo boolean,
  p_show_bio boolean,
  p_show_links boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  name text := btrim(p_display_name);
  pid uuid;
begin
  if uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if name is null or char_length(name) not between 1 and 100 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;
  if coalesce(p_photo_path, '') <> '' and p_photo_path not like uid::text || '/%' then
    raise exception 'invalid_photo_path: a photo must be stored in your own folder' using errcode = '22023';
  end if;

  update public.profiles
  set display_name = name,
      country = nullif(p_country, ''),
      bio = nullif(btrim(p_bio), ''),
      links = coalesce(p_links, '{}'),
      photo_path = nullif(p_photo_path, ''),
      show_photo = coalesce(p_show_photo, false),
      show_bio = coalesce(p_show_bio, false),
      show_links = coalesce(p_show_links, false)
  where id = uid;

  select p.id into pid from public.players p where p.user_id = uid;
  if pid is null then
    insert into public.players (display_name, country, user_id, created_by)
    values (name, nullif(p_country, ''), uid, uid)
    returning id into pid;
  else
    update public.players set display_name = name, country = nullif(p_country, '') where id = pid;
  end if;
  return pid;
end;
$$;
revoke all on function public.save_profile(text, text, text, text[], text, boolean, boolean, boolean) from public, anon;
grant execute on function public.save_profile(text, text, text, text[], text, boolean, boolean, boolean) to authenticated;

-- Public face of a profile: name and country always (once saved); photo, bio
-- and links only when opted in. Never the email, never a child. The view runs
-- with its owner's rights so anonymous readers (public pages, M6) can use it.
create view public.public_profiles as
select
  p.id as user_id,
  pl.id as player_id,
  p.display_name,
  p.country,
  case when p.show_photo then p.photo_path end as photo_path,
  case when p.show_bio then p.bio end as bio,
  case when p.show_links then p.links else '{}'::text[] end as links
from public.profiles p
join public.players pl on pl.user_id = p.id
where p.display_name is not null and not pl.is_child;

revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Avatar storage: public bucket, 2 MB, images only, own folder only
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Admin functions
-- ---------------------------------------------------------------------------

-- Users with their email (which only admins may see), searchable, paged.
create function public.admin_list_users(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, email text, display_name text, is_admin boolean, is_organiser boolean,
  created_at timestamptz, player_id uuid
)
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
  select u.id, u.email::text, pr.display_name, pr.is_admin, pr.is_organiser, u.created_at, pl.id
  from auth.users u
  join public.profiles pr on pr.id = u.id
  left join public.players pl on pl.user_id = u.id
  where coalesce(btrim(p_search), '') = ''
     or strpos(lower(u.email), lower(btrim(p_search))) > 0
     or strpos(lower(coalesce(pr.display_name, '')), lower(btrim(p_search))) > 0
  order by u.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
end;
$$;

-- Link a guest player to a user account (claim).
create function public.admin_link_player(p_player uuid, p_user uuid)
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
  update public.players set user_id = p_user where id = p_player;
end;
$$;

-- Entries that would collide if source were merged into target.
create function public.merge_conflicts(p_source uuid, p_target uuid)
returns table (tournament_id uuid, tournament_name text, tournament_status public.tournament_status, category text)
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
  select t.id, t.name, t.status, coalesce(c.name, c.kind::text)
  from public.entries a
  join public.entries b on b.category_id = a.category_id and b.player_id = p_target
  join public.categories c on c.id = a.category_id
  join public.tournaments t on t.id = c.tournament_id
  where a.player_id = p_source
  order by t.event_date desc, t.name;
end;
$$;

-- Merge a duplicate (source) into the player that survives (target): entries
-- move, the private notes are combined, legacy id and child flag carry over,
-- and the source row is removed. Anything that would lose data is refused.
create function public.merge_players(p_source uuid, p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.players;
  t public.players;
  sn text;
  tn text;
begin
  if not private.is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  if p_source = p_target then
    raise exception 'merge_same_player' using errcode = '23514';
  end if;
  select * into s from public.players where id = p_source for update;
  select * into t from public.players where id = p_target for update;
  if s.id is null or t.id is null then
    raise exception 'player_not_found' using errcode = 'P0002';
  end if;
  if s.user_id is not null then
    raise exception 'merge_source_has_account: merge the guest into the account holder, not the other way round' using errcode = '23514';
  end if;
  if (s.is_child or t.is_child) and t.user_id is not null then
    raise exception 'player_is_child: the result would be a child linked to an account' using errcode = '23514';
  end if;
  if s.legacy_id is not null and t.legacy_id is not null then
    raise exception 'merge_two_legacy_ids: both players carry a legacy id; one would be lost' using errcode = '23514';
  end if;
  if exists (select 1 from public.merge_conflicts(p_source, p_target)) then
    raise exception 'merge_conflict: both players have an entry in the same category of the same tournament' using errcode = '23505';
  end if;

  select note into sn from public.player_private_notes where player_id = s.id;
  select note into tn from public.player_private_notes where player_id = t.id;
  if sn is not null and tn is not null and char_length(tn) + char_length(sn) + 5 > 1000 then
    raise exception 'merge_note_too_long: the combined private notes exceed 1000 characters' using errcode = '23514';
  end if;

  update public.entries set player_id = t.id where player_id = s.id;

  if sn is not null then
    if tn is null then
      insert into public.player_private_notes (player_id, note, updated_by) values (t.id, sn, auth.uid());
    else
      update public.player_private_notes set note = tn || E'\n---\n' || sn, updated_by = auth.uid() where player_id = t.id;
    end if;
  end if;

  delete from public.players where id = s.id;
  update public.players
  set legacy_id = coalesce(legacy_id, s.legacy_id), is_child = is_child or s.is_child
  where id = t.id;
end;
$$;

revoke all on function
  public.admin_list_users(text, integer, integer),
  public.admin_link_player(uuid, uuid),
  public.merge_conflicts(uuid, uuid),
  public.merge_players(uuid, uuid)
from public, anon;
grant execute on function
  public.admin_list_users(text, integer, integer),
  public.admin_link_player(uuid, uuid),
  public.merge_conflicts(uuid, uuid),
  public.merge_players(uuid, uuid)
to authenticated;

-- Player changes (create, rename, link, clear is_child, merge, delete) are
-- audited too. Rows carry no tournament, so only admins can read them.
create trigger audit_players
  after insert or update or delete on public.players
  for each row execute function private.audit_row();
