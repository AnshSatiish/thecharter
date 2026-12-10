# Supabase (the deployed site's database)

The live site on Vercel does not call the FastAPI backend. Projects uploaded by administrators, the Events and Sponsors lists, and administrator sign-in are stored in Supabase. The frontend reaches it with the public "anon" key in `frontend/config.js`; row-level security in these files decides what that key may read and write.

## Run order

In the Supabase dashboard: **SQL Editor → New query → paste the file → Run**. Every file is safe to run again.

| File | What it sets up |
|---|---|
| `migrations/001_schema.sql` | `projects` table, `admins` table, `is_admin()` and the `project-files` storage bucket, with row-level security |
| `migrations/002_pages.sql` | `events` and `sponsors` tables for the Events and Sponsors pages (needs 001) |
| `migrations/003_security.sql` | Removes privileges the public roles never need, on top of row-level security. Run it again after adding tables |
| `migrations/004_super_admin.sql` | The super administrator (the project owner): `super_admins` and `admin_requests` tables, active/suspended administrators, and the functions behind the site's Administrators section (needs 001 and 003) |

## Sign-in with an email code (no passwords, no Supabase Auth)

The site never asks for a password: it emails a one-time code. Since 2026-12-09 this is The Charter's own sign-in, not
Supabase Auth: two Vercel functions, `frontend/api/auth/send-code.js` and `verify-code.js`, make the 6-digit code,
keep a keyed hash of it for 10 minutes, send the email through Gmail (`frontend/api/_lib/smtp.js`, template in
`email-template.js`), check the code and return a 12-hour token signed with the project's JWT secret. Supabase is only
the database: it accepts that token, so the row-level security rules (`is_admin()` and the rest) are unchanged.
Accounts stay in the same `auth.users` table, because projects and administrators point at those ids.

Set this up once:

1. **SQL editor**: run `migrations/007_login_codes.sql` (the code table and the email-to-account lookup).
2. **A Gmail account for sending** (a team address is best): turn on 2-Step Verification, then Google Account →
   Security → App passwords → create one. It is 16 characters.
3. **Vercel → the project → Settings → Environment Variables** (Production), then redeploy:
   - `SMTP_USER`: the Gmail address; `SMTP_PASS`: its app password
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API → service_role key (server only, never in config.js)
   - `SUPABASE_JWT_SECRET`: Supabase → Project Settings → API → JWT secret

Limits: one code per email every 45 seconds, six an hour, 120 sign-in emails an hour for the whole site, five wrong
tries per code. Gmail allows about 500 emails a day.

## Make the project owner the super administrator (once, after 004)

Create the owner's account first (Authentication → Users → Add user), then run:

```sql
insert into public.super_admins (user_id) select id from auth.users where email = 'owner@example.com';
```

The super administrator has every administrator right. After signing in as Administrator on the site, they see an
**Administrators** button: there they approve or refuse requests for access, add an existing account by its email,
and suspend, restore or remove administrators. No other administrator can do any of this.

## Add an administrator

From the site, the super administrator does it in **Administrators** (the person's account must exist: Authentication
→ Users → Add user). A person whose account exists but is not an administrator can also choose **Ask for administrator
access** when signing in; the request waits for the super administrator. Without the site, the SQL editor still works:

```sql
insert into public.admins (user_id) select id from auth.users where email = 'name@example.com';
```

Full security guide: `docs/security/postgresql.md`.
