// Sign-in gate, sign-out, the travel route on the globe.
// ---------- sign-in gate: an email one-time code from Supabase, no password (FR1). Without Supabase (local
// development) any email enters the demo. ----------
const gate=$("gate"), SESSION_KEY="charter.session";
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
const cap = s => s ? s[0].toUpperCase()+s.slice(1).toLowerCase() : s;
const readSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY)); } catch { return null; } };
// Every sign-in lasts 12 hours at most, "keep me signed in" or not; then the gate asks again. A record without
// a sign-in time (saved before this rule) counts as expired.
const SESSION_MAX=12*60*60*1000;
const sessionExpired = s => !(s?.at > 0) || Date.now()-s.at > SESSION_MAX;
// Two views: students explore, search and save; administrators also upload. The upload itself is enforced by
// Supabase (row-level security allows writes only from accounts in the admins table), not by hiding the button.
let isAdmin=false;
function applyUser(email, role){
  // name and institution come from the email (first.last@school → First Last, School) until the holder edits them
  loadProfile(email);
  isAdmin = role==="admin";
  ME.role = isAdmin ? "Administrator" : ME.role;
  $("userBtn").textContent=ME.given.toUpperCase();
  $("adminOpen").hidden=!isAdmin;
  if (!isAdmin && !adminEl.hidden) $("adminClose").click();
  if (!isAdmin) { isSuper=false; $("supersOpen").hidden=true; $("supersBox").hidden=true; }
}
let gRole="student";
const PAUSED_NOTE="Email sign-in is paused for now: enter your institutional email to explore the map. Publishing a project still needs an administrator sign-in.";
$("gRole").onclick=e=>{ const b=e.target.closest("[data-role]"); if (!b) return; gRole=b.dataset.role;
  $("gRole").querySelectorAll("[data-role]").forEach(x=>x.setAttribute("aria-checked", x===b));
  $("gNote").textContent = !EMAIL_SIGNIN ? PAUSED_NOTE : gRole==="admin"
    ? "Administrators sign in with the email of their Charter account. We email a one-time code; no password is stored. Only accounts on the administrator list can upload projects."
    : STUDENT_OPEN ? STUDENT_OPEN_NOTE
    : "Students can explore, search and save projects. We email you a one-time code to sign in; no password is created or stored.";
  resetGate();
  $("gErr").textContent=""; };
// Step 1 emails a one-time code; step 2 checks it. Administrators must already have an account (no code is sent to
// an unknown email); students get an account the first time. After the code, an administrator must be an active
// administrator (or the super administrator); another account is offered a request for access.
let gStep="email", gSentTo="";
const EMAIL_SIGNIN = window.CHARTER_EMAIL_SIGNIN !== false;   // config.js can pause email sign-in
// config.js: students enter with their email alone (no code, no approval); administrators still get a code
const STUDENT_OPEN = window.CHARTER_STUDENT_OPEN === true;
const STUDENT_OPEN_NOTE = "Students can explore, search and save projects. Enter any email to start; no code and no password.";
const needsCode = () => sb && EMAIL_SIGNIN && !(STUDENT_OPEN && gRole!=="admin");
function resetGate(){
  gStep="email"; gSentTo=""; $("gCode").value=""; $("gCode").removeAttribute("aria-invalid");
  $("gCodeWrap").hidden=true; $("gSent").hidden=true; $("gEmail").disabled=false;
  $("gSubmit").textContent = needsCode() ? "Email me a code" : "Enter the map"; $("gSubmit").disabled=false;
}
function otpError(error){
  const m=String(error?.message || "");
  if (/signups? not allowed|user not found/i.test(m))
    return gRole==="admin" ? "There is no Charter account for this email. Ask the project owner to create it."
                           : "Student accounts are not open yet. Ask the project owner.";
  if (/rate limit|only request this after|security purposes/i.test(m)) return "A code was sent a moment ago. Wait a minute, then send a new one.";
  if (/expired|invalid|token/i.test(m)) return "That code did not work or has expired. Check it, or send a new one.";
  return m || "That did not work. Try again.";
}
async function sendCode(email){
  // the email has a code and a link; the link comes back to this same page
  const { error } = await sb.auth.signInWithOtp({ email, options:{ shouldCreateUser: gRole!=="admin", emailRedirectTo: location.origin + location.pathname } });
  return error ? otpError(error) : null;
}
function showCodeStep(email){
  gStep="code"; gSentTo=email; $("gEmail").disabled=true;
  $("gCodeWrap").hidden=false; $("gSent").hidden=false;
  $("gSentTxt").textContent=`Check your email at ${email}: type the code here, or open the link in this browser.`;
  $("gSubmit").textContent="Enter the map"; $("gCode").focus();
}
$("gBack").onclick=()=>{ resetGate(); $("gErr").textContent=""; $("gEmail").focus(); };
$("gResend").onclick=async()=>{
  $("gResend").disabled=true; const err=await sendCode(gSentTo); $("gResend").disabled=false;
  $("gErr").textContent = err || ""; if (!err) $("gSentTxt").textContent=`We sent a new email to ${gSentTo}. Only the newest code or link works.`;
};
// Opening the emailed link signs the person in: Supabase has already read the token from the address, so the gate
// lets them in, as administrator when the account is one (otherwise as a student).
async function enterFromLink(session){
  history.replaceState(null, "", location.pathname + location.search);
  const email=session?.user?.email;
  if (!email) { $("gErr").textContent="That sign-in link did not work. Ask for a new email."; return; }
  const { data:ok } = await sb.rpc("is_admin");
  gRole = ok===true ? "admin" : "student";
  $("gRole").querySelectorAll("[data-role]").forEach(x=>x.setAttribute("aria-checked", x.dataset.role===gRole));
  $("gEmail").value=email; enterMap(email);
}
function enterMap(email){
  try { ($("gKeep").checked ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify({email, role:gRole, at:Date.now()})); } catch {}
  resetGate(); applyUser(email, gRole); unlock(true);
  if (gRole==="admin") refreshSuper();
}
function lock(){
  document.body.classList.add("locked"); gate.hidden=false; gate.classList.remove("leaving");
  showGateView("gSignin"); resetGate(); $("gErr").textContent="";
  closeCard(); state.auto=true; state.k=1; syncZoom(); resize(); $("gEmail").focus();
}
function unlock(animate){
  const finish=()=>{ document.body.classList.remove("locked"); gate.hidden=true; resize(); };
  if (!animate) return finish();
  gate.classList.add("leaving");
  setTimeout(finish, reduce ? 0 : 420);
}
function showGateView(id){ for (const f of ["gSignin","gReq","gInst"]) $(f).hidden = f!==id; const first=$(id).querySelector("input:not(:disabled)"); if (first && !gate.hidden) first.focus(); }
$("gSignin").addEventListener("submit",async e=>{
  e.preventDefault();
  $("gErr").textContent="";
  if (gStep==="email"){
    const email=$("gEmail").value.trim(), bad=!validEmail(email);
    $("gEmail").setAttribute("aria-invalid",bad);
    if (bad) { $("gErr").textContent="Enter your institutional email, like name@university.edu."; return $("gEmail").focus(); }
    if (gRole!=="admin" && !(await memberGate(email, STUDENT_OPEN))) return;   // UC6: only approved members enter
    if (!needsCode()) return enterMap(email); // local development, sign-in paused, or open student entry: no email is sent
    $("gSubmit").disabled=true; $("gSubmit").textContent="Sending…";
    const err=await sendCode(email);
    $("gSubmit").disabled=false;
    if (err) { $("gSubmit").textContent="Email me a code"; $("gErr").textContent=err; return; }
    return showCodeStep(email);
  }
  const token=$("gCode").value.replace(/\s/g,""), bad=!/^\d{6,10}$/.test(token);
  $("gCode").setAttribute("aria-invalid",bad);
  if (bad) { $("gErr").textContent="Type the code from the email (6 digits)."; return $("gCode").focus(); }
  $("gSubmit").disabled=true; $("gSubmit").textContent="Checking…";
  const { error } = await sb.auth.verifyOtp({ email:gSentTo, token, type:"email" });
  $("gSubmit").disabled=false; $("gSubmit").textContent="Enter the map";
  if (error) { $("gErr").textContent=otpError(error); return $("gCode").focus(); }
  if (gRole==="admin"){
    const { data:ok } = await sb.rpc("is_admin");
    if (ok!==true){ const { data:status } = await sb.rpc("my_admin_request"); resetGate(); return offerAdminRequest(status); }
  }
  enterMap(gSentTo);
});
if (window.CHARTER_EMAIL_SIGNIN===false) $("gNote").textContent=PAUSED_NOTE;
else if (STUDENT_OPEN) $("gNote").textContent=STUDENT_OPEN_NOTE;
resetGate(); // the button reads "Email me a code" when Supabase is connected
function signOut(){
  try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch {}
  if (sb) sb.auth.signOut();
  closeProfile(); showRoute(false); adminEl.hidden=true; syncHeader(); closeStory(); lock();
}
// Checked every minute and whenever the tab comes back into view, so an open tab is also signed out on time.
function expireSession(){
  const s=readSession(); if (!s || !sessionExpired(s) || !gate.hidden) return;
  signOut(); $("gErr").textContent="You were signed out after 12 hours. Sign in again to continue.";
}
setInterval(expireSession, 60000);
document.addEventListener("visibilitychange", ()=>{ if (!document.hidden) expireSession(); });

// The holder's saved places, joined as great-circle legs from home, drawn on the globe.
var routeLegs=null; // var: draw() can run before this line executes
function showRoute(on){
  routeLegs = on ? (()=>{ const s=[ME.home, ...savedEntries().map(e=>[e.p.lng,e.p.lat])]; return s.slice(1).map((to,i)=>[s[i],to]); })() : null;
  $("routeTxt").textContent=`Showing ${ME.given}'s route · ${savedEntries().length} ${isAdmin ? "projects" : "saved projects"}`;
  $("routechip").hidden=!on; state.auto=false;
  if (on) flyTo(ME.home); else draw();
}
$("routeOff").onclick=()=>showRoute(false);
function drawRoute(){
  if (!routeLegs) return;
  ctx.save(); ctx.beginPath(); path({type:"Sphere"}); ctx.clip();
  ctx.setLineDash([6,4]); ctx.lineWidth=2.2; ctx.strokeStyle=GLOBE.route; ctx.lineCap="round";
  for (const [a,b] of routeLegs){ ctx.beginPath(); path({type:"LineString",coordinates:[a,b]}); ctx.stroke(); }
  ctx.setLineDash([]);
  if (isVisible(ME.home)){ const [x,y]=projection(ME.home); ctx.fillStyle=GLOBE.route; ctx.strokeStyle="#fff"; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(x,y,6,0,7); ctx.fill(); ctx.stroke();
    const home=`Home · ${(ME.based || "").split(",")[0] || "Home"}`;
    ctx.font="600 11px 'Instrument Sans', system-ui, sans-serif"; ctx.textAlign="left"; ctx.lineJoin="round";
    ctx.lineWidth=3.5; ctx.strokeStyle=GLOBE.placeHalo; ctx.strokeText(home,x+10,y+4);
    ctx.fillStyle=GLOBE.placeText; ctx.fillText(home,x+10,y+4); }
  ctx.restore();
}

