// Animation loop and start-up. Loaded last: every other file has defined its names by now.
// ---------- loop ----------
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
let prev=performance.now();
function loop(now){
  const dt=now-prev; prev=now;
  const covered = !story.hidden || !adminEl.hidden || !profileEl.hidden || !sitePg.hidden || !lbEl.hidden || document.hidden;
  if (covered) { /* the globe is not visible */ }
  else if (state.auto && !reduce && !picking && state.proj==="globe"){ state.rot[0]+=dt*0.004; lastMove=now; draw(); }
  else if (geoHi && hiAllowed && !drawnHi && state.k>=HI_ZOOM && now-lastMove>240) draw();   // view settled: sharpen once
  requestAnimationFrame(loop);
}

// ---------- boot ----------
fetch("data/countries-110m.json").then(r=>r.json()).then(world=>{
  geoLo=toGeo(world); draw();
  if (hiAllowed) setTimeout(()=>fetch("data/countries-50m.json").then(r=>r.json()).then(w=>{ geoHi=toGeo(w); }).catch(()=>{}), 1200);
}).catch(()=>{ document.querySelector(".hint").textContent="Country shapes failed to load. Pins still work."; });
addEventListener("resize",resize);
if (innerWidth<760) setPanel(false);
{ let s=readSession();
  if (s && sessionExpired(s)) {   // older than 12 hours: sign out (the database token too) and ask again
    try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch {}
    if (sb) charterAuth.signOut();
    if (s.email) setTimeout(()=>{ $("gErr").textContent="You were signed out after 12 hours. Sign in again to continue."; });
    s=null;
  }
  if (s?.email && validEmail(s.email)) {
    applyUser(s.email, s.role);
    // an administrator view needs a live sign-in token; if it has expired, fall back to the student view
    // and a suspended administrator is back to the student view at once
    // (while email sign-in is paused there is no session yet: the upload page's own administrator sign-in comes
    // first, and Supabase still refuses any write without it)
    if (s.role==="admin" && sb) charterAuth.getSession().then(async ({ data }) => {
      if (!data.session) return EMAIL_SIGNIN ? applyUser(s.email, "student") : undefined;
      const { data:ok } = await sb.rpc("is_admin");
      if (ok!==true) return applyUser(s.email, "student");
      refreshSuper();
    });
  } else {
    document.body.classList.add("locked"); gate.hidden=false; $("gEmail").focus();
  } }
resize(); refresh(); requestAnimationFrame(loop);
loadFromApi();
