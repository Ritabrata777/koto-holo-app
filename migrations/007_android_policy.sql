begin;
create table if not exists public.hs_android_policy (
  singleton boolean primary key default true check (singleton),
  minimum_code integer not null check (minimum_code between 1 and 2100000000)
);
alter table public.hs_android_policy enable row level security;
revoke all on public.hs_android_policy from public, anon, authenticated;
insert into public.hs_android_policy (minimum_code) values (1000002)
on conflict (singleton) do nothing;

create or replace function public.hs_android_min_version()
returns integer language sql stable security definer set search_path = ''
as $$ select minimum_code from public.hs_android_policy where singleton $$;
revoke all on function public.hs_android_min_version() from public, anon, authenticated;
grant execute on function public.hs_android_min_version() to anon;
notify pgrst, 'reload schema';
commit;
