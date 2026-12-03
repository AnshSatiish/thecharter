-- The Charter: the super administrator (the project owner at The Charter), who approves, suspends and removes
-- administrators (use case UC7, requirement FR18).
--
-- Run once in the Supabase dashboard after 001 to 003: SQL Editor -> New query -> paste this file -> Run.
-- Safe to run again.
--
-- Then make the project owner the super administrator. Their account must exist first
-- (Authentication -> Users -> Add user):
--   insert into public.super_admins (user_id) select id from auth.users where email = 'owner@example.com';
--
-- How it works
--   * The super administrator has every administrator right (is_admin() is true for them).
--   * An administrator can be active or suspended; a suspended administrator loses every right at once, because all
--     the "Admins ..." policies in 001 and 002 go through is_admin().
--   * A signed-in account that is not an administrator can ask for access (request_admin_access); the super
--     administrator approves or refuses the request, or adds an existing account by its email.
--   * Nobody changes these tables from the site directly: every change goes through the functions below, which check
--     is_super_admin() first. Administrators cannot make themselves or anyone else an administrator.

create table if not exists public.super_admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.admins add column if not exists status text not null default 'active';
alter table public.admins add column if not exists added_by uuid references auth.users (id) on delete set null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'admins_status_check') then
    alter table public.admins add constraint admins_status_check check (status in ('active', 'suspended'));
  end if;
end $$;

create table if not exists public.admin_requests (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  reason       text check (reason is null or char_length(reason) <= 500),
  status       text not null default 'pending' check (status in ('pending', 'refused')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references auth.users (id) on delete set null
);

alter table public.super_admins enable row level security;
alter table public.admin_requests enable row level security;
alter table public.admins enable row level security;
revoke all on public.super_admins, public.admin_requests from anon, authenticated;
revoke all on public.admins from anon;
revoke insert, update, delete, truncate, references, trigger on public.admins from authenticated;

-- ---------- who is who ----------
create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.super_admins where user_id = auth.uid());
$$;

-- Replaces the version in 001: suspended administrators no longer count, and the super administrator always does.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_super_admin()
      or exists (select 1 from public.admins where user_id = auth.uid() and status = 'active');
$$;

create or replace function public.require_super_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then
    raise exception 'Only the super administrator can do this.' using errcode = '42501';
  end if;
end $$;

-- ---------- for any signed-in account ----------
create or replace function public.request_admin_access(p_reason text default null) returns text
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if public.is_admin() then
    return 'already an administrator';
  end if;
  insert into public.admin_requests (user_id, reason) values (auth.uid(), left(p_reason, 500))
  on conflict (user_id) do update
    set reason = excluded.reason, status = 'pending', requested_at = now(), decided_at = null, decided_by = null;
  return 'requested';
end $$;

create or replace function public.my_admin_request() returns text
language sql stable security definer set search_path = public as $$
  select status from public.admin_requests where user_id = auth.uid();
$$;

-- ---------- for the super administrator only ----------
create or replace function public.admin_overview()
returns table (user_id uuid, email text, kind text, status text, since timestamptz, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_super_admin();
  return query
    select s.user_id, u.email::text, 'super'::text, 'active'::text, s.added_at, null::text
      from public.super_admins s join auth.users u on u.id = s.user_id
    union all
    select a.user_id, u.email::text, 'admin'::text, a.status, a.added_at, null::text
      from public.admins a join auth.users u on u.id = a.user_id
     where a.user_id not in (select s2.user_id from public.super_admins s2)
    union all
    select r.user_id, u.email::text, 'request'::text, r.status, r.requested_at, r.reason
      from public.admin_requests r join auth.users u on u.id = r.user_id
     where r.status = 'pending'
    order by 3, 5;
end $$;

create or replace function public.admin_approve(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_super_admin();
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'No such account.';
  end if;
  insert into public.admins (user_id, added_by, status) values (p_user, auth.uid(), 'active')
  on conflict (user_id) do update set status = 'active', added_by = auth.uid();
  delete from public.admin_requests where user_id = p_user;
end $$;

create or replace function public.admin_refuse(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_super_admin();
  update public.admin_requests set status = 'refused', decided_at = now(), decided_by = auth.uid()
   where user_id = p_user and status = 'pending';
  if not found then
    raise exception 'There is no pending request from this account.';
  end if;
end $$;

create or replace function public.admin_add_by_email(p_email text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_user uuid;
begin
  perform public.require_super_admin();
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No account uses that email. Create it first in Supabase (Authentication -> Users).';
  end if;
  perform public.admin_approve(v_user);
  return v_user;
end $$;

create or replace function public.admin_set_status(p_user uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_super_admin();
  if p_status not in ('active', 'suspended') then
    raise exception 'The status must be active or suspended.';
  end if;
  if exists (select 1 from public.super_admins where user_id = p_user) then
    raise exception 'The super administrator cannot be suspended from the site.';
  end if;
  update public.admins set status = p_status where user_id = p_user;
  if not found then
    raise exception 'This account is not an administrator.';
  end if;
end $$;

create or replace function public.admin_remove(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_super_admin();
  if exists (select 1 from public.super_admins where user_id = p_user) then
    raise exception 'The super administrator cannot be removed from the site.';
  end if;
  delete from public.admins where user_id = p_user;
  if not found then
    raise exception 'This account is not an administrator.';
  end if;
end $$;

-- Only the site roles may call these; the super-administrator ones check is_super_admin() inside.
revoke execute on function public.is_super_admin(), public.require_super_admin(), public.request_admin_access(text),
  public.my_admin_request(), public.admin_overview(), public.admin_approve(uuid), public.admin_refuse(uuid),
  public.admin_add_by_email(text), public.admin_set_status(uuid, text), public.admin_remove(uuid) from public, anon;
grant execute on function public.is_super_admin(), public.request_admin_access(text), public.my_admin_request(),
  public.admin_overview(), public.admin_approve(uuid), public.admin_refuse(uuid), public.admin_add_by_email(text),
  public.admin_set_status(uuid, text), public.admin_remove(uuid) to authenticated;
revoke execute on function public.require_super_admin() from authenticated;
grant execute on function public.is_admin() to anon, authenticated;
