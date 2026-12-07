-- The Charter: member profiles, saved projects, the member directory, contacts, messages and opportunities
-- (use case UC3, requirements FR8 and FR9).
--
-- Run once in the Supabase dashboard after 005_institutions_members.sql: SQL Editor -> New query -> paste -> Run.
-- Safe to run again.
--
-- How it works
--   * The field passport (profile), the saved projects and the upload stamps are kept per member, so they follow the
--     member to any device. Removing a member (UC6, A3) deletes all of it.
--   * Members choose whether they appear in the member directory. The directory shows names, institutions, fields
--     and interests, never email addresses.
--   * A member asks another member to become a contact; the other accepts or declines. Only contacts can message each
--     other. Either side can remove the contact; the messages between them stay until one of them is removed.
--   * Administrators post opportunities (jobs, internships, fellowships, calls). Everyone can read them.
--   * Every function below finds the caller first:
--       - with a Supabase session (email code sign-in, or an administrator's sign-in), the session's email is used and
--         the email the page sends is ignored;
--       - with no session, the email the page sends is trusted ONLY while app_settings.identity_by_email is true.
--         That matches the site while email sign-in is paused (CHARTER_EMAIL_SIGNIN = false). While it is true,
--         anyone who types someone else's email acts as them, messages included. Once email sign-in is on, run:
--             update public.app_settings set identity_by_email = false;
--   * Only approved members (UC6) and active administrators can use any of this.
--   * Nothing here is sent to any AI model.

-- ---------- settings ----------
create table if not exists public.app_settings (
  id                boolean primary key default true check (id),   -- a single row
  identity_by_email boolean not null default true
);
insert into public.app_settings (id) values (true) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;

-- ---------- tables ----------
create table if not exists public.member_profiles (
  member_id  bigint primary key references public.members (id) on delete cascade,
  given      text check (given is null or char_length(given) <= 100),
  surname    text check (surname is null or char_length(surname) <= 100),
  university text check (university is null or char_length(university) <= 200),
  degree     text check (degree is null or char_length(degree) <= 200),
  field      text check (field is null or char_length(field) <= 200),
  based      text check (based is null or char_length(based) <= 200),
  bio        text check (bio is null or char_length(bio) <= 1500),
  interests  text[] not null default '{}' check (cardinality(interests) <= 20),
  listed     boolean not null default true,      -- shown in the member directory
  since      date not null default current_date,
  updated_at timestamptz not null default now()
);

create table if not exists public.member_stamps (
  member_id  bigint not null references public.members (id) on delete cascade,
  project_id text not null check (char_length(project_id) between 1 and 100),
  how        text not null check (how in ('saved', 'uploaded')),
  on_date    date not null default current_date,
  primary key (member_id, project_id, how)
);

create table if not exists public.contacts (
  id         bigint generated always as identity primary key,
  from_id    bigint not null references public.members (id) on delete cascade,
  to_id      bigint not null references public.members (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  note       text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (from_id <> to_id)
);
-- one link per pair of members, whichever side asked
create unique index if not exists contacts_pair on public.contacts (least(from_id, to_id), greatest(from_id, to_id));

create table if not exists public.messages (
  id        bigint generated always as identity primary key,
  from_id   bigint not null references public.members (id) on delete cascade,
  to_id     bigint not null references public.members (id) on delete cascade,
  body      text not null check (char_length(body) between 1 and 2000),
  sent_at   timestamptz not null default now(),
  read_at   timestamptz
);
create index if not exists messages_pair on public.messages (least(from_id, to_id), greatest(from_id, to_id), sent_at);

create table if not exists public.opportunities (
  id           bigint generated always as identity primary key,
  title        text not null check (char_length(title) between 1 and 300),
  organisation text not null check (char_length(organisation) between 1 and 200),
  kind         text not null default 'job' check (kind in ('job', 'internship', 'fellowship', 'grant', 'call', 'other')),
  location     text check (location is null or char_length(location) <= 200),
  url          text check (url is null or url ~* '^https?://'),
  closes_on    date,
  description  text check (description is null or char_length(description) <= 2000),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.member_profiles enable row level security;
alter table public.member_stamps enable row level security;
alter table public.contacts enable row level security;
alter table public.messages enable row level security;
alter table public.opportunities enable row level security;
revoke all on public.member_profiles, public.member_stamps, public.contacts, public.messages from anon, authenticated;

-- opportunities: everyone reads, administrators write (same rules as events and sponsors)
drop policy if exists "Anyone can read opportunities" on public.opportunities;
create policy "Anyone can read opportunities" on public.opportunities for select to anon, authenticated using (true);
drop policy if exists "Admins add opportunities" on public.opportunities;
create policy "Admins add opportunities" on public.opportunities for insert to authenticated with check (public.is_admin());
drop policy if exists "Admins edit opportunities" on public.opportunities;
create policy "Admins edit opportunities" on public.opportunities for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins remove opportunities" on public.opportunities;
create policy "Admins remove opportunities" on public.opportunities for delete to authenticated using (public.is_admin());
grant select on public.opportunities to anon, authenticated;
grant insert, update, delete on public.opportunities to authenticated;

-- ---------- who is calling ----------
-- The caller's member id. An active administrator without a member row gets one (approved), so they have a profile too.
create or replace function public.uc3_me(p_email text) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text;
  m public.members;
begin
  if auth.uid() is not null then
    v_email := lower((select email from auth.users where id = auth.uid()));
  elsif (select identity_by_email from public.app_settings) then
    v_email := lower(trim(p_email));
  else
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into m from public.members where email = v_email;
  if m.id is null and auth.uid() is not null and public.is_admin() then
    insert into public.members (email, kind, status, decided_at, decided_by)
    values (v_email, 'individual', 'approved', now(), auth.uid()) returning * into m;
  end if;
  if m.id is null or m.status <> 'approved' then
    raise exception 'Only approved members can do this.' using errcode = '42501';
  end if;
  return m.id;
end $$;

-- a member's public name: their passport name, or the name on their request, or the part of the email before @
create or replace function public.uc3_name(p_id bigint) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(concat_ws(' ', p.given, p.surname)), ''), nullif(m.name, ''), initcap(split_part(m.email, '@', 1)))
    from public.members m left join public.member_profiles p on p.member_id = m.id where m.id = p_id;
$$;

-- ---------- profile and stamps ----------
-- Everything the profile page needs in one call. The profile is null until the member saves it once.
create or replace function public.my_profile(p_email text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  return jsonb_build_object(
    'member_id', v_me,
    'profile', (select to_jsonb(p) - 'member_id' from public.member_profiles p where p.member_id = v_me),
    'stamps', coalesce((select jsonb_agg(jsonb_build_object('id', s.project_id, 'how', s.how, 'on', s.on_date) order by s.on_date)
                          from public.member_stamps s where s.member_id = v_me), '[]'::jsonb));
end $$;

create or replace function public.profile_save(p_email text, p jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  insert into public.member_profiles (member_id, given, surname, university, degree, field, based, bio, interests, listed, since)
  values (v_me, nullif(trim(p->>'given'), ''), nullif(trim(p->>'surname'), ''), nullif(trim(p->>'university'), ''),
          nullif(trim(p->>'degree'), ''), nullif(trim(p->>'field'), ''), nullif(trim(p->>'based'), ''), nullif(trim(p->>'bio'), ''),
          coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(coalesce(p->'interests', '[]'::jsonb)) x where trim(x) <> ''), '{}'),
          coalesce((p->>'listed')::boolean, true), coalesce((p->>'since')::date, current_date))
  on conflict (member_id) do update set
    given = excluded.given, surname = excluded.surname, university = excluded.university, degree = excluded.degree,
    field = excluded.field, based = excluded.based, bio = excluded.bio, interests = excluded.interests,
    listed = excluded.listed, since = least(public.member_profiles.since, excluded.since), updated_at = now();
end $$;

-- save or unsave a project (how = 'saved'), or record an upload stamp (how = 'uploaded', administrators only)
create or replace function public.stamp_set(p_email text, p_project text, p_how text, p_on boolean, p_date date default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  if p_how not in ('saved', 'uploaded') then raise exception 'Unknown stamp.'; end if;
  if p_how = 'uploaded' and not public.is_admin() then raise exception 'Only an administrator uploads projects.' using errcode = '42501'; end if;
  if p_on then
    insert into public.member_stamps (member_id, project_id, how, on_date) values (v_me, p_project, p_how, coalesce(p_date, current_date))
    on conflict (member_id, project_id, how) do nothing;
  else
    delete from public.member_stamps where member_id = v_me and project_id = p_project and how = p_how;
  end if;
end $$;

-- ---------- the member directory (FR8: member discovery and advanced search) ----------
-- Listed, approved members, filtered by words (name, institution, field, interests, about) and by role.
create or replace function public.member_directory(p_email text, p_query text default null, p_role text default null)
returns table (member_id bigint, name text, role text, institution text, field text, based text, bio text,
               interests text[], contact text)
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  return query
  select m.id, public.uc3_name(m.id), m.role,
         coalesce(p.university, i.name, m.affiliation), p.field, p.based, p.bio, p.interests,
         (select case when c.status = 'accepted' then 'contact'
                      when c.from_id = v_me then 'asked'          -- waiting, or declined: the asker is not told
                      when c.status = 'pending' then 'asks you'
                      end                                          -- you declined them: you can still ask
            from public.contacts c where least(c.from_id, c.to_id) = least(v_me, m.id) and greatest(c.from_id, c.to_id) = greatest(v_me, m.id))
    from public.members m
    join public.member_profiles p on p.member_id = m.id and p.listed
    left join public.institutions i on i.id = m.institution_id
   where m.status = 'approved' and m.id <> v_me
     and (p_role is null or m.role = p_role)
     and (coalesce(trim(p_query), '') = '' or
          concat_ws(' ', p.given, p.surname, p.university, i.name, m.affiliation, p.field, p.degree, p.based, p.bio,
                    array_to_string(p.interests, ' ')) ilike '%' || trim(p_query) || '%')
   order by public.uc3_name(m.id)
   limit 200;
end $$;

-- ---------- contacts ----------
create or replace function public.contact_request(p_email text, p_member bigint, p_note text default null) returns text
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email); c public.contacts;
begin
  if p_member = v_me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.members where id = p_member and status = 'approved') then raise exception 'No such member.'; end if;
  select * into c from public.contacts where least(from_id, to_id) = least(v_me, p_member) and greatest(from_id, to_id) = greatest(v_me, p_member);
  if c.id is null then
    insert into public.contacts (from_id, to_id, note) values (v_me, p_member, nullif(trim(p_note), ''));
    return 'asked';
  elsif c.status = 'accepted' then return 'contact';
  elsif c.status = 'pending' and c.to_id = v_me then   -- they had asked you: asking back accepts
    update public.contacts set status = 'accepted', decided_at = now() where id = c.id; return 'contact';
  elsif c.status = 'declined' and c.to_id = v_me then   -- you declined them before and now ask: start again from you
    update public.contacts set from_id = v_me, to_id = p_member, status = 'pending', note = nullif(trim(p_note), ''),
      created_at = now(), decided_at = null where id = c.id; return 'asked';
  else return 'asked';   -- already asked, or they declined: nothing changes and they are not told again
  end if;
end $$;

create or replace function public.contact_answer(p_email text, p_member bigint, p_accept boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  update public.contacts set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now()
   where from_id = p_member and to_id = v_me and status = 'pending';
  if not found then raise exception 'No request from this member.'; end if;
end $$;

create or replace function public.contact_remove(p_email text, p_member bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  delete from public.contacts where least(from_id, to_id) = least(v_me, p_member) and greatest(from_id, to_id) = greatest(v_me, p_member);
end $$;

-- contacts, requests both ways, the last message and the unread count
create or replace function public.my_contacts(p_email text)
returns table (member_id bigint, name text, institution text, state text, note text, since timestamptz,
               last_body text, last_at timestamptz, last_mine boolean, unread int)
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  return query
  select o.id, public.uc3_name(o.id), coalesce(p.university, i.name, o.affiliation),
         case when c.status = 'accepted' then 'contact' when c.from_id = v_me then 'asked' else 'asks you' end,
         case when c.status = 'pending' and c.to_id = v_me then c.note end,
         coalesce(c.decided_at, c.created_at),
         lm.body, lm.sent_at, lm.from_id = v_me,
         (select count(*)::int from public.messages x where x.from_id = o.id and x.to_id = v_me and x.read_at is null)
    from public.contacts c
    join public.members o on o.id = case when c.from_id = v_me then c.to_id else c.from_id end
    left join public.member_profiles p on p.member_id = o.id
    left join public.institutions i on i.id = o.institution_id
    left join lateral (select x.body, x.sent_at, x.from_id from public.messages x
                        where least(x.from_id, x.to_id) = least(v_me, o.id) and greatest(x.from_id, x.to_id) = greatest(v_me, o.id)
                        order by x.sent_at desc limit 1) lm on true
   where (c.from_id = v_me or c.to_id = v_me) and c.status <> 'declined' and o.status = 'approved'
   order by (c.status = 'pending' and c.to_id = v_me) desc, coalesce(lm.sent_at, c.decided_at, c.created_at) desc;
end $$;

-- ---------- messages (FR8, FR9) ----------
create or replace function public.messages_with(p_email text, p_member bigint)
returns table (id bigint, mine boolean, body text, sent_at timestamptz, read_at timestamptz)
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  update public.messages x set read_at = now() where x.from_id = p_member and x.to_id = v_me and x.read_at is null;
  return query select x.id, x.from_id = v_me, x.body, x.sent_at, x.read_at from public.messages x
   where least(x.from_id, x.to_id) = least(v_me, p_member) and greatest(x.from_id, x.to_id) = greatest(v_me, p_member)
   order by x.sent_at limit 500;
end $$;

create or replace function public.message_send(p_email text, p_member bigint, p_body text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_me bigint := public.uc3_me(p_email);
begin
  if not exists (select 1 from public.contacts c join public.members o on o.id = p_member and o.status = 'approved'
                  where c.status = 'accepted' and least(c.from_id, c.to_id) = least(v_me, p_member)
                    and greatest(c.from_id, c.to_id) = greatest(v_me, p_member)) then
    raise exception 'You can only message your contacts.' using errcode = '42501';
  end if;
  if coalesce(char_length(trim(p_body)), 0) = 0 then raise exception 'Write a message first.'; end if;
  insert into public.messages (from_id, to_id, body) values (v_me, p_member, trim(p_body));
end $$;

-- ---------- who may call what ----------
revoke execute on function public.uc3_me(text), public.uc3_name(bigint), public.my_profile(text), public.profile_save(text, jsonb),
  public.stamp_set(text, text, text, boolean, date), public.member_directory(text, text, text), public.contact_request(text, bigint, text),
  public.contact_answer(text, bigint, boolean), public.contact_remove(text, bigint), public.my_contacts(text),
  public.messages_with(text, bigint), public.message_send(text, bigint, text) from public;
grant execute on function public.my_profile(text), public.profile_save(text, jsonb), public.stamp_set(text, text, text, boolean, date),
  public.member_directory(text, text, text), public.contact_request(text, bigint, text), public.contact_answer(text, bigint, boolean),
  public.contact_remove(text, bigint), public.my_contacts(text), public.messages_with(text, bigint), public.message_send(text, bigint, text)
  to anon, authenticated;
