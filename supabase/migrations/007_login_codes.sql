-- 007: The Charter's own email-code sign-in (replaces Supabase Auth's email codes, 2026-12-09).
-- The Vercel functions in frontend/api/auth make and check the codes and send the email; this table keeps a keyed hash
-- of each code (never the code), and login_user_id finds the account id behind an email. Only the server's service
-- role can use either: the table has row-level security on and no policies, and the function is not granted to
-- anon or authenticated. Run once in the Supabase SQL editor.

create table if not exists public.login_codes (
  id          bigint generated always as identity primary key,
  email       text not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  code_hash   text not null,
  attempts    int  not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index if not exists login_codes_email_created on public.login_codes (email, created_at desc);
create index if not exists login_codes_created on public.login_codes (created_at);

alter table public.login_codes enable row level security;
revoke all on public.login_codes from anon, authenticated;

create or replace function public.login_user_id(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) order by created_at limit 1;
$$;
revoke all on function public.login_user_id(text) from public, anon, authenticated;
grant execute on function public.login_user_id(text) to service_role;
