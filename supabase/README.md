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
