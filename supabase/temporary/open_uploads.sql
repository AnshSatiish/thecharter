-- TEMPORARY: lets the upload page publish without the administrator sign-in (2026-12-07, partner's documents).
-- Visitors may only ADD projects (always unverified) and add files to the project-files bucket.
-- Editing and deleting still need an administrator. Undo with close_uploads.sql the same day.
grant insert on public.projects to anon;
drop policy if exists "Temporary: anyone adds unverified projects" on public.projects;
create policy "Temporary: anyone adds unverified projects" on public.projects
  for insert to anon with check (verified = false);
drop policy if exists "Temporary: anyone uploads project files" on storage.objects;
create policy "Temporary: anyone uploads project files" on storage.objects
  for insert to anon with check (bucket_id = 'project-files');
