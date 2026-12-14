// The preview card that opens when a pin is selected; flying to a point.
// ---------- card ----------
const card=document.getElementById("card");
function select(d){
  state.selected=d.id; state.auto=false;
  flyTo([d.lng,d.lat]);
  const p=d.p;
  if (d.kind==="project"){
    card.innerHTML=`<div class="card" role="dialog" aria-label="Project preview">
      <button class="x" type="button" aria-label="Close preview"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      ${p.imgs ? `<img class="ph" src="${esc(img(p))}" alt="">` : ""}
      <div class="bd">
        ${catLabel(p.cat)}
        <h3>${esc(p.title)}</h3>
        <p class="meta"><b>${esc(p.author)}</b>${p.verified?CHECK:""}${p.aff ? `<br>${esc(p.aff)}` : ""}</p>
        <p class="meta">${esc(p.loc)}, ${p.year}${p.verified ? "" : "<br>Curation pending, details not yet checked"}</p>
        <div class="card-acts"><button class="open btn primary" type="button">Open project</button>${saveBtn(p,"btn save-btn")}</div>
      </div></div>`;
    card.querySelector(".open").onclick=()=>openStory(p);
  } else {
    card.innerHTML=`<div class="card" role="dialog" aria-label="Researcher preview">
      <button class="x" type="button" aria-label="Close preview"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <div class="bd">
        <span class="catl"><span class="disc${d.journalist ? " journo" : ""}" aria-hidden="true"></span>${d.journalist?"Journalist":"Academic"}</span>
        <h3>${esc(p.author)}</h3>
        <p class="meta">${[p.prof,p.aff].filter(Boolean).map(esc).join("<br>")}</p>
        <p class="meta">Works in ${esc(p.loc)}. Shown at region level.</p>
        <div class="card-acts"><button class="open btn primary" type="button">See their project</button></div>
      </div></div>`;
    card.querySelector(".open").onclick=()=>openStory(p);
  }
  card.querySelector(".x").onclick=closeCard;
  card.hidden=false; card._d=d; stage.classList.add("has-card"); placePins();
}
function closeCard(){ card.hidden=true; card._d=null; state.selected=null; stage.classList.remove("has-card"); placePins(); }
function positionCard(){
  const d=card._d; if (!d || card.hidden) return;
  const el=card.firstElementChild;
  if (!isVisible([d.lng,d.lat])) { el.style.visibility="hidden"; return; }
  el.style.visibility="";
  if (W<=760){ el.style.left=el.style.top=""; return; }   // phones: the card sits at the bottom (CSS)
  // beside the pin, joined to it by a line; on its other side when there is no room to the right
  const [x,y0]=projection([d.lng,d.lat]), y=y0-stage.offsetTop-(hasPhoto(d) ? 27 : 0), gap=46;
  const w=el.offsetWidth, h=el.offsetHeight, flip=x+gap+w>W-14, room=stage.clientHeight-stripH();
  const top=Math.max(12, Math.min(room-h-12, y-h/2));
  // no room on either side of the pin (tablets): under it, at the foot of the map
  const under=flip && x-gap-w<indexW()+8;
  el.classList.toggle("under", under);
  if (under){ el.style.left=indexW()+(W-indexW()-w)/2+"px"; el.style.top=room-h-14+"px"; return; }
  el.classList.toggle("flip", flip);
  el.style.left=(flip ? x-gap-w : x+gap)+"px"; el.style.top=top+"px";
  el.style.setProperty("--py", Math.max(10, Math.min(h-10, y-top))+"px");
}
function flyTo([lng,lat]){
  const from=state.rot.slice(), to=[-lng, state.proj==="globe" ? -lat+12 : 0];
  if (to[0]-from[0]>180) to[0]-=360; if (from[0]-to[0]>180) to[0]+=360;
  const kFrom=state.k, kTo=Math.max(state.k, state.proj==="globe"?1.35:1.6);
  const i=d3.interpolate(from,to), dur=matchMedia("(prefers-reduced-motion: reduce)").matches?0:900;
  d3.transition().duration(dur).ease(d3.easeCubicInOut).tween("fly",()=>tt=>{
    state.rot=i(tt); state.k=kFrom+(kTo-kFrom)*tt; lastMove=performance.now(); syncZoom(); draw(); });
}

