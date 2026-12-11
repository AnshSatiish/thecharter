// Live data for the deployed site. Projects that administrators upload are stored in Supabase
// (database, file storage and administrator sign-in); see supabase/migrations/001_schema.sql.
// Both values come from the Supabase dashboard: Project Settings -> API. The anon key is public by
// design: the database's row-level security decides what it may read and write. Never put the
// service_role key here.
window.CHARTER_SUPABASE_URL = "https://gzpehxnpswhaonhimbhu.supabase.co";
window.CHARTER_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6cGVoeG5wc3doYW9uaGltYmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2MzcxNzIsImV4cCI6MjEwOTIxMzE3Mn0.FDFVOfUt2iPMqGh-GaA8wcEJ7Tm_G63pXNUY2ynJ1SI";
// Email sign-in with a one-time code from The Charter's own sign-in service (frontend/api/auth, since 2026-12-09; it
// replaced Supabase Auth). Codes are sent through the Gmail account in the SMTP_USER / SMTP_PASS settings in Vercel.
// false = paused: the sign-in screen lets anyone in with an institutional email and sends nothing.
window.CHARTER_EMAIL_SIGNIN = false;   // PAUSED 2026-12-11 for the final presentation demo (SMTP_PASS not set yet); set back to true after it
// Students enter with their email alone: no code, no approval (2026-12-09, so the audience of the final presentation
// can sign in from the QR code). Administrators still sign in with a code. false = students get a code again.
window.CHARTER_STUDENT_OPEN = true;
// Member approval (UC6, supabase/migrations/005). false = nobody is kept out at the sign-in screen: no request form,
// no waiting for approval, and a suspended or refused member still gets in (2026-12-09, the owner's choice for now).
// The administrators' member lists keep working. true = only approved members enter, as UC6 describes.
window.CHARTER_MEMBER_APPROVAL = false;
// TEMPORARY (2026-12-07, loading the partner's documents): true = the upload page publishes without the administrator
// sign-in. Only works while supabase/temporary/open_uploads.sql is applied; set back to false and run
// supabase/temporary/close_uploads.sql when done.
window.CHARTER_OPEN_UPLOADS = true;
