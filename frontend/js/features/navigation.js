// Map tools (projection, researcher mode, borders, places) and header navigation.
// ---------- tools ----------
document.querySelectorAll("[data-proj]").forEach(b=>b.onclick=()=>{
  state.proj=b.dataset.proj; state.panY=0;
  document.querySelectorAll("[data-proj]").forEach(x=>x.setAttribute("aria-pressed", x===b));
  if (state.proj!=="globe") state.rot[1]=0;
  draw();
});
// Globe style: the satellite imagery or the classic drawn atlas (render.js remembers the choice)
// (render.js loads after this file, so its names are only used inside the click handler)
document.querySelectorAll("[data-gstyle]").forEach(b=>{
  b.onclick=()=>setGlobeStyle(b.dataset.gstyle);
});
// Dark mode for the paper surfaces (panels, pages, profile, upload); the choice is applied before paint in index.html
const themeBtn=document.getElementById("themeBtn");
const syncThemeBtn=()=>{ const dark=document.documentElement.dataset.theme==="dark";
  themeBtn.setAttribute("aria-pressed", dark); themeBtn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  themeBtn.title = dark ? "Light mode" : "Dark mode"; };
themeBtn.onclick=()=>{ const dark=document.documentElement.dataset.theme!=="dark";
  if (dark) document.documentElement.dataset.theme="dark"; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem("charter.theme", dark ? "dark" : "light"); } catch {}
  syncThemeBtn(); };
syncThemeBtn();
const modeBtn=document.getElementById("mode");
modeBtn.onclick=()=>{ state.researchers=!state.researchers; modeBtn.setAttribute("aria-pressed",state.researchers);
  closeCard(); refresh(); };
const tog=(id,key,after)=>{ const b=document.getElementById(id); b.onclick=()=>{ state[key]=!state[key]; b.setAttribute("aria-pressed",state[key]); after&&after(); draw(); }; };
tog("borders","borders"); tog("places","places");

// Pages (project, upload, profile) open under the site header. Only one is open at a time.
// The section pages (New entries, Community, Events, Sponsors) sit just below them, so a project opened from one
// returns to it when closed.
const sitePg=document.getElementById("sitePage");
let curPage=null;
function closePages(){
  if (!lbEl.hidden) lbEl.hidden=true;
  sitePg.hidden=true; curPage=null;
  story.hidden=true; adminEl.hidden=true; syncHeader(); profileEl.hidden=true; syncHeader(); draw();
}
function syncHeader(){
  const home = story.hidden && adminEl.hidden && profileEl.hidden && sitePg.hidden;
  const map=document.getElementById("navMap"); home ? map.setAttribute("aria-current","page") : map.removeAttribute("aria-current");
  document.querySelectorAll(".nav [data-page]").forEach(b=>{
    if (!sitePg.hidden && story.hidden && adminEl.hidden && profileEl.hidden && b.dataset.page===curPage) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current"); });
  document.getElementById("adminOpen").setAttribute("aria-pressed", !adminEl.hidden);
  document.getElementById("userBtn").setAttribute("aria-pressed", !profileEl.hidden);
}
function goHome(e){ e?.preventDefault(); closePages(); closeCard(); stage.scrollTop=0; document.getElementById("homeLink").blur(); }
document.getElementById("homeLink").onclick=goHome;
document.getElementById("navMap").onclick=goHome;

// Where the strip under the map has no room (narrow windows and phones), its switches fold into one Map view button. A tap outside or Escape folds them away again.
const tools=document.getElementById("tools"), mapOpts=document.getElementById("mapOpts");
function setMapOpts(open){ tools.classList.toggle("open",open); mapOpts.setAttribute("aria-expanded",open); }
mapOpts.onclick=()=>setMapOpts(!tools.classList.contains("open"));
document.addEventListener("pointerdown",e=>{ if (tools.classList.contains("open") && !tools.contains(e.target)) setMapOpts(false); });
document.addEventListener("keydown",e=>{ if (e.key==="Escape" && tools.classList.contains("open")) { setMapOpts(false); mapOpts.focus(); } });
