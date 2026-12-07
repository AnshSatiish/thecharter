-- Closes what open_uploads.sql opened: back to administrators only.
drop policy if exists "Temporary: anyone adds unverified projects" on public.projects;
drop policy if exists "Temporary: anyone uploads project files" on storage.objects;
revoke insert on public.projects from anon;
