-- M0: minimal profiles table carrying the role flags (PRD 4.1, 6).
-- M1 builds the full schema on top of this; M2 adds profile fields and admin screens.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  is_admin boolean not null default false,
  is_organiser boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.profiles is
  'One row per signed-in user. Holds the additive role flags admin and organiser.';

alter table public.profiles enable row level security;

-- Users can read only their own row. They can never write it: role changes are
-- made by admins (M2) or by the documented first-admin SQL step.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

-- Every new auth user gets a profile with no roles.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
