// Live data for the deployed site. Projects that administrators upload are stored in Supabase
// (database, file storage and administrator sign-in); see supabase/migrations/001_schema.sql.
// Both values come from the Supabase dashboard: Project Settings -> API. The anon key is public by
// design: the database's row-level security decides what it may read and write. Never put the
// service_role key here.
window.CHARTER_SUPABASE_URL = "https://gzpehxnpswhaonhimbhu.supabase.co";
window.CHARTER_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6cGVoeG5wc3doYW9uaGltYmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2MzcxNzIsImV4cCI6MjEwOTIxMzE3Mn0.FDFVOfUt2iPMqGh-GaA8wcEJ7Tm_G63pXNUY2ynJ1SI";
// Email sign-in with a one-time code from Supabase Auth (on since 2026-12-07, the partner's request). false = paused:
// the sign-in screen lets anyone in with an institutional email and sends nothing. Codes only reach every inbox
// once Supabase sends through a real mail provider (Authentication -> Emails -> SMTP settings); see supabase/README.md.
window.CHARTER_EMAIL_SIGNIN = true;
// Students enter with their email alone: no code, no approval (2026-12-09, so the audience of the final presentation
// can sign in from the QR code). Administrators still sign in with a code. false = students get a code again.
window.CHARTER_STUDENT_OPEN = true;
// Member approval (UC6, supabase/migrations/005). false = nobody is kept out at the sign-in screen: no request form,
// no waiting for approval, and a suspended or refused member still gets in (2026-12-09, the owner's choice for now).
// The administrators' member lists keep working. true = only approved members enter, as UC6 describes.
window.CHARTER_MEMBER_APPROVAL = false;
// Administrator sign-in on the upload page. true = a one-time code by email; false = email and password (the
// password is set once in the Supabase SQL editor).
window.CHARTER_ADMIN_EMAIL_CODE = true;
// TEMPORARY (2026-12-07, loading the partner's documents): true = the upload page publishes without the administrator
// sign-in. Only works while supabase/temporary/open_uploads.sql is applied; set back to false and run
// supabase/temporary/close_uploads.sql when done.
window.CHARTER_OPEN_UPLOADS = true;
