// Live data for the deployed site. Projects that administrators upload are stored in Supabase
// (database, file storage and administrator sign-in); see supabase/migrations/001_schema.sql.
// Both values come from the Supabase dashboard: Project Settings -> API. The anon key is public by
// design: the database's row-level security decides what it may read and write. Never put the
// service_role key here.
window.CHARTER_SUPABASE_URL = "https://gzpehxnpswhaonhimbhu.supabase.co";
window.CHARTER_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6cGVoeG5wc3doYW9uaGltYmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2MzcxNzIsImV4cCI6MjEwOTIxMzE3Mn0.FDFVOfUt2iPMqGh-GaA8wcEJ7Tm_G63pXNUY2ynJ1SI";
// Email sign-in (one-time code or link from Supabase Auth). false = paused: the sign-in screen lets anyone in with
// an institutional email and sends nothing. Turn it back to true once the email sender works. While paused,
// publishing still needs a real administrator sign-in: Supabase refuses writes from anyone else.
window.CHARTER_EMAIL_SIGNIN = false;
// Administrator sign-in on the upload page. false = email and password (the password is set once in the Supabase
// SQL editor); true = a one-time code by email. Back to true once the email sender is reliable.
window.CHARTER_ADMIN_EMAIL_CODE = false;
// TEMPORARY (2026-12-07, loading the partner's documents): true = the upload page publishes without the administrator
// sign-in. Only works while supabase/temporary/open_uploads.sql is applied; set back to false and run
// supabase/temporary/close_uploads.sql when done.
window.CHARTER_OPEN_UPLOADS = true;
