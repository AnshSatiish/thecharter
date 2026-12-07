-- The Charter: institutions and members (use case UC6, requirements FR16 and FR17).
--
-- Run once in the Supabase dashboard after 001 to 004: SQL Editor -> New query -> paste this file -> Run.
-- Safe to run again.
--
-- How it works
--   * An institution asks to be verified (name, country, website, email domain, contact person). An administrator
--     approves it (verified: its profile is public and its email domain admits members), refuses it with a reason,
--     edits its profile, suspends it or restores it. Two institutions can never own the same email domain (E1).
--   * A person whose email belongs to a verified institution's domain joins automatically as an institutional member.
--     Anyone else (an independent researcher, a freelance journalist) sends a request that waits for an administrator.
--   * Administrators approve or refuse requests (with a reason when refusing), and suspend, restore or remove any
--     member. While an institution is suspended, its members become individual members waiting for review (A2).
--   * Every decision is recorded with the administrator who made it and the date.
--   * Nobody changes these tables from the site directly: every change goes through the functions below. The ones for
--     visitors only add a request or read a status; the rest check is_admin() first.
--   * No password is stored and nothing here is sent to any AI model.

create table if not exists public.institutions (
  id            bigint generated always as identity primary key,
  name          text not null check (char_length(name) between 2 and 200),
  country       text check (country is null or char_length(country) <= 100),
  website       text check (website is null or website ~* '^https?://'),
  email_domain  text not null check (email_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  logo_url      text check (logo_url is null or logo_url ~* '^https?://'),
  description   text check (description is null or char_length(description) <= 1000),
  contact_name  text check (contact_name is null or char_length(contact_name) <= 200),
  contact_email text check (contact_email is null or char_length(contact_email) <= 320),
  status        text not null default 'pending' check (status in ('pending', 'verified', 'refused', 'suspended')),
  reason        text check (reason is null or char_length(reason) <= 500),
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid references auth.users (id) on delete set null
);
-- E1: a domain belongs to one institution at most (among verified and suspended ones)
create unique index if not exists institutions_domain_owned
  on public.institutions (email_domain) where status in ('verified', 'suspended');

create table if not exists public.members (
  id             bigint generated always as identity primary key,
  email          text not null unique check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  name           text check (name is null or char_length(name) <= 200),
  role           text check (role is null or role in ('student', 'researcher', 'faculty', 'journalist', 'other')),
  affiliation    text check (affiliation is null or char_length(affiliation) <= 200),
  links          text check (links is null or char_length(links) <= 500),
  note           text check (note is null or char_length(note) <= 500),
  kind           text not null default 'individual' check (kind in ('institutional', 'individual')),
  institution_id bigint references public.institutions (id) on delete set null,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'refused', 'suspended')),
  reason         text check (reason is null or char_length(reason) <= 500),
  requested_at   timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     uuid references auth.users (id) on delete set null
);

alter table public.institutions enable row level security;
alter table public.members enable row level security;
revoke all on public.institutions, public.members from anon, authenticated;

-- ---------- helpers ----------
create or replace function public.require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can do this.' using errcode = '42501';
  end if;
end $$;

-- the verified institution that owns an email's domain (mail.mcgill.ca matches mcgill.ca)
create or replace function public.institution_for_email(p_email text) returns bigint
language sql stable security definer set search_path = public as $$
  select i.id from public.institutions i
   where i.status = 'verified'
     and (lower(split_part(p_email, '@', 2)) = i.email_domain
          or lower(split_part(p_email, '@', 2)) like '%.' || i.email_domain)
   order by length(i.email_domain) desc limit 1;
$$;

-- ---------- for visitors (anyone) ----------
-- Where an email stands. A person from a verified institution is admitted on the spot.
create or replace function public.member_gate(p_email text)
returns table (status text, kind text, institution text, reason text)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_inst  bigint := public.institution_for_email(v_email);
  m       public.members;
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Enter a valid email.';
  end if;
  select * into m from public.members where email = v_email;
  if m.id is null and v_inst is not null then
    insert into public.members (email, kind, institution_id, status, decided_at)
    values (v_email, 'institutional', v_inst, 'approved', now()) returning * into m;
  elsif m.id is not null and m.status in ('pending', 'approved') and v_inst is not null and m.kind = 'individual' then
    -- their institution has been verified since: they become an institutional member
    update public.members set kind = 'institutional', institution_id = v_inst, status = 'approved',
      reason = null, decided_at = now() where id = m.id returning * into m;
  end if;
  if m.id is null then
    return query select 'none'::text, null::text, null::text, null::text;
  else
    return query select m.status, m.kind, (select name from public.institutions where id = m.institution_id),
      case when m.status in ('refused', 'suspended') then m.reason end;
  end if;
end $$;

-- A person outside a verified institution asks for access. Sending it again updates a pending or refused request.
create or replace function public.member_request(p_email text, p_name text, p_role text, p_affiliation text,
  p_links text default null, p_note text default null) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_status text;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Add your name.'; end if;
  select status into v_status from (select * from public.member_gate(v_email)) g;
  if v_status in ('approved', 'suspended') then return v_status; end if;
  insert into public.members (email, name, role, affiliation, links, note)
  values (v_email, left(trim(p_name), 200), p_role, left(nullif(trim(p_affiliation), ''), 200),
          left(nullif(trim(p_links), ''), 500), left(nullif(trim(p_note), ''), 500))
  on conflict (email) do update set name = excluded.name, role = excluded.role, affiliation = excluded.affiliation,
    links = excluded.links, note = excluded.note, status = 'pending', reason = null, requested_at = now(),
    decided_at = null, decided_by = null;
  return 'pending';
end $$;

-- An institution asks to be verified.
create or replace function public.institution_request(p_name text, p_country text, p_website text, p_domain text,
  p_contact_name text, p_contact_email text, p_description text default null) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_domain text := lower(trim(both '.@ ' from coalesce(p_domain, '')));
  v_owner text;
begin
  select name into v_owner from public.institutions where email_domain = v_domain and status in ('verified', 'suspended');
  if v_owner is not null then
    raise exception 'The domain % already belongs to %.', v_domain, v_owner;
  end if;
  if exists (select 1 from public.institutions where email_domain = v_domain and status = 'pending') then
    return 'already requested';
  end if;
  insert into public.institutions (name, country, website, email_domain, contact_name, contact_email, description)
  values (trim(p_name), nullif(trim(p_country), ''), nullif(trim(p_website), ''), v_domain,
          nullif(trim(p_contact_name), ''), nullif(lower(trim(p_contact_email)), ''), nullif(trim(p_description), ''));
  return 'pending';
end $$;

-- Verified institutions, for the public Community page (no contact details).
create or replace function public.public_institutions()
returns table (id bigint, name text, country text, website text, logo_url text, description text, members bigint)
language sql stable security definer set search_path = public as $$
  select i.id, i.name, i.country, i.website, i.logo_url, i.description,
         (select count(*) from public.members m where m.institution_id = i.id and m.status = 'approved')
    from public.institutions i where i.status = 'verified' order by i.name;
$$;

-- ---------- for administrators ----------
create or replace function public.uc6_institutions()
returns table (id bigint, name text, country text, website text, email_domain text, logo_url text, description text,
  contact_name text, contact_email text, status text, reason text, requested_at timestamptz, decided_at timestamptz,
  decided_by text, members bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return query
    select i.id, i.name, i.country, i.website, i.email_domain, i.logo_url, i.description, i.contact_name, i.contact_email,
           i.status, i.reason, i.requested_at, i.decided_at, u.email::text,
           (select count(*) from public.members m where m.institution_id = i.id and m.status = 'approved')
      from public.institutions i left join auth.users u on u.id = i.decided_by
     order by (i.status = 'pending') desc, i.name;
end $$;

create or replace function public.uc6_members()
returns table (id bigint, email text, name text, role text, affiliation text, links text, note text, kind text,
  institution text, status text, reason text, requested_at timestamptz, decided_at timestamptz, decided_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return query
    select m.id, m.email, m.name, m.role, m.affiliation, m.links, m.note, m.kind, i.name, m.status, m.reason,
           m.requested_at, m.decided_at, u.email::text
      from public.members m left join public.institutions i on i.id = m.institution_id
      left join auth.users u on u.id = m.decided_by
     order by (m.status = 'pending') desc, m.requested_at desc;
end $$;

-- Approve (verified), refuse, suspend or restore (verified again) an institution.
create or replace function public.institution_decide(p_id bigint, p_status text, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  i public.institutions;
  v_owner text;
begin
  perform public.require_admin();
  if p_status not in ('verified', 'refused', 'suspended') then
    raise exception 'The status must be verified, refused or suspended.';
  end if;
  select * into i from public.institutions where id = p_id;
  if i.id is null then raise exception 'No such institution.'; end if;
  if p_status = 'refused' and coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason when refusing.';
  end if;
  if p_status = 'verified' then
    select name into v_owner from public.institutions
     where email_domain = i.email_domain and status in ('verified', 'suspended') and id <> i.id;
    if v_owner is not null then
      raise exception 'The domain % already belongs to %. Resolve that first.', i.email_domain, v_owner;
    end if;
  end if;
  update public.institutions set status = p_status, reason = case when p_status = 'verified' then null else left(trim(p_reason), 500) end,
    decided_at = now(), decided_by = auth.uid() where id = p_id;
  if p_status = 'verified' then
    -- people from this domain who were waiting, or admitted individually, become institutional members
    update public.members m set kind = 'institutional', institution_id = p_id, status = 'approved', reason = null,
      decided_at = now(), decided_by = auth.uid()
     where m.status in ('pending', 'approved') and public.institution_for_email(m.email) = p_id;
  elsif p_status = 'suspended' then
    -- A2: its members are treated as individual members until an administrator reviews them
    update public.members set kind = 'individual', institution_id = null, status = 'pending',
      reason = 'Institution suspended: waiting for review.', decided_at = now(), decided_by = auth.uid()
     where institution_id = p_id and status = 'approved';
  end if;
end $$;

-- Add an institution (verified at once) or edit one's profile.
create or replace function public.institution_save(p_id bigint, p_name text, p_country text, p_website text,
  p_domain text, p_logo_url text, p_description text) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare
  v_domain text := lower(trim(both '.@ ' from coalesce(p_domain, '')));
  v_owner text;
  v_id bigint;
begin
  perform public.require_admin();
  select name into v_owner from public.institutions
   where email_domain = v_domain and status in ('verified', 'suspended') and id is distinct from p_id;
  if v_owner is not null then
    raise exception 'The domain % already belongs to %.', v_domain, v_owner;
  end if;
  if p_id is null then
    insert into public.institutions (name, country, website, email_domain, logo_url, description, status, decided_at, decided_by)
    values (trim(p_name), nullif(trim(p_country), ''), nullif(trim(p_website), ''), v_domain, nullif(trim(p_logo_url), ''),
            nullif(trim(p_description), ''), 'verified', now(), auth.uid())
    returning id into v_id;
    perform public.institution_decide(v_id, 'verified');
  else
    update public.institutions set name = trim(p_name), country = nullif(trim(p_country), ''), website = nullif(trim(p_website), ''),
      email_domain = v_domain, logo_url = nullif(trim(p_logo_url), ''), description = nullif(trim(p_description), '')
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'No such institution.'; end if;
  end if;
  return v_id;
end $$;

-- Approve, refuse, suspend or restore (approved again) a member.
create or replace function public.member_decide(p_id bigint, p_status text, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_status not in ('approved', 'refused', 'suspended') then
    raise exception 'The status must be approved, refused or suspended.';
  end if;
  if p_status = 'refused' and coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason when refusing.';
  end if;
  update public.members set status = p_status,
    reason = case when p_status = 'approved' then null else left(trim(p_reason), 500) end,
    decided_at = now(), decided_by = auth.uid() where id = p_id;
  if not found then raise exception 'No such member.'; end if;
end $$;

-- A3: remove a member (their saved projects live on their own device and go with their profile).
create or replace function public.member_remove(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_admin();
  delete from public.members where id = p_id;
  if not found then raise exception 'No such member.'; end if;
end $$;

-- ---------- who may call what ----------
revoke execute on function public.require_admin(), public.institution_for_email(text), public.member_gate(text),
  public.member_request(text, text, text, text, text, text), public.institution_request(text, text, text, text, text, text, text),
  public.public_institutions(), public.uc6_institutions(), public.uc6_members(), public.institution_decide(bigint, text, text),
  public.institution_save(bigint, text, text, text, text, text, text), public.member_decide(bigint, text, text),
  public.member_remove(bigint) from public;
grant execute on function public.member_gate(text), public.member_request(text, text, text, text, text, text),
  public.institution_request(text, text, text, text, text, text, text), public.public_institutions() to anon, authenticated;
grant execute on function public.uc6_institutions(), public.uc6_members(), public.institution_decide(bigint, text, text),
  public.institution_save(bigint, text, text, text, text, text, text), public.member_decide(bigint, text, text),
  public.member_remove(bigint) to authenticated;
