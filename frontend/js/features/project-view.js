// Full project page, photo viewer (lightbox) and nearby projects.
// ---------- story view ----------
const story=document.getElementById("story");
// Remember what had focus when an overlay opens, and give it back when the overlay closes.
const focusBefore={};
function rememberFocus(k){ focusBefore[k]=document.activeElement; }
function restoreFocus(k){ const el=focusBefore[k]; focusBefore[k]=null; if (el && el.isConnected && el.offsetParent!==null) el.focus(); }
function openStory(p){
  rememberFocus("story"); adminEl.hidden=true; syncHeader(); profileEl.hidden=true;
  const shot=(i,lead)=>`<figure class="${lead ? "lead" : "ph"}"><button class="shot" type="button" data-i="${i}" aria-label="View photograph ${i+1} full screen"><img src="${esc(imgFull(p,i))}" alt="Photograph ${i+1} from ${esc(p.title)}"${lead ? "" : ' loading="lazy"'}></button>${!lead && p.caps?.[i] ? `<figcaption>${esc(p.caps[i])}</figcaption>` : ""}</figure>`;
  const noImg=!p.imgs, role=[p.prof,p.aff].filter(Boolean).map(esc).join(", ");
  // The document leads when there are no photographs (a thesis): it is the work itself.
  const docs=p.docs?.length ? `<div class="docs">${p.docs.map(d=>`<a class="doc" href="${esc(/^https?:/.test(d.url) || !d.url.startsWith("/") ? d.url : API_BASE+d.url)}" target="_blank" rel="noopener">
      <svg class="doc-ic" viewBox="0 0 32 40" aria-hidden="true"><path d="M3 1.5h18l8.5 8.5v28.5H3z"/><path d="M21 1.5V10h8.5M9 18h14M9 24h14M9 30h9"/></svg>
      <span class="doc-t"><strong>Read the document</strong><span>${[d.title || d.filename, d.pages ? `${d.pages} page${d.pages===1?"":"s"}` : "", d.size_bytes ? fmtSize(d.size_bytes) : "PDF"].filter(Boolean).map(esc).join(", ")}</span></span></a>`).join("")}</div>` : "";
  const facts=`<dl class="facts">
        <div><dt>Place</dt><dd>${esc(p.loc)}</dd></div>
        <div><dt>Date</dt><dd>${fmtDate(p.date)}</dd></div>
        <div><dt>Category</dt><dd>${catLabel(p.cat)}</dd></div>
        <div><dt>Status</dt><dd>${p.verified?"Curated and checked":"Curation pending"}</dd></div>
      </dl>`;
  const loc=`<figure class="plate-loc">${locatorSVG(p)}<figcaption>${fmtCoord(p.lat,p.lng)}</figcaption></figure>`;
  story.classList.toggle("noimg", noImg);
  story.innerHTML=`<div class="story-in">
    <nav class="crumbs" aria-label="You are here"><button type="button" class="home" id="storyClose">Map</button><span aria-hidden="true">/</span><span aria-current="page">Project</span><span class="end">${saveBtn(p,"btn save-btn")}</span></nav>
    <header class="st-head"><h2 class="ttl">${esc(p.title)}</h2>
      <p class="by"><b>${esc(p.author)}</b>${p.verified?CHECK:""}${role ? `<span>${role}</span>` : ""}</p></header>
    ${noImg ? "" : `<div class="st-row">${shot(0,true)}<div class="side">${facts}${p.caps?.[0] ? `<p class="leadcap">${esc(p.caps[0])}</p>` : ""}</div></div>`}
    <div class="st-row"><div class="st-text">
        ${p.desc ? `<p class="lede">${esc(p.desc)}</p>` : ""}
        ${docs}
        ${p.summary ? `<h3>Summary</h3><p class="sum">${esc(p.summary)}</p>` : ""}
        ${p.web ? `<p class="links"><a href="${esc(p.web)}" target="_blank" rel="noopener">Visit the author's website</a></p>` : ""}
      </div><div class="side">${loc}${noImg ? facts : ""}</div></div>
    ${p.imgs>1 ? `<div class="grid">${Array.from({length:p.imgs-1},(_,i)=>shot(i+1)).join("")}</div>` : ""}
    ${canAddPhotos(p) ? addPhotosBox(p) : ""}
    <div class="st-foot">
      <section><h3>Nearby projects</h3><div class="nearby" id="nearby"><p class="quiet">Loading…</p></div></section>
      ${p.sdgs.length || p.kw.length ? `<section>${p.sdgs.length ? `<h3>UN Sustainable Development Goals</h3><div class="kws">${p.sdgs.map(sdgTile).join("")}</div>` : ""}
        ${p.kw.length ? `<h3>Keywords</h3><p class="kwl">${p.kw.map(esc).join(", ")}</p>` : ""}</section>` : ""}
    </div>
    <p class="rights">${p.uploaded ? "Photographs and documents remain the property of their authors." : "Photographs remain the property of their author. Mockup, sample data."}</p>
  </div>`;
  story.hidden=false; story.scrollTop=0; syncHeader();
  document.getElementById("storyClose").onclick=closeStory;
  document.getElementById("storyClose").focus();
  story.querySelectorAll(".shot").forEach(b=>b.onclick=()=>openLb(p,+b.dataset.i));
  standTall();
  wireAddPhotos(p);
  loadNearby(p);
}

// An upright lead photograph leaves room beside it: the text moves up next to it and the photograph stays in view.
function standTall(){
  const pic=story.querySelector(".lead img"); if (!pic) return;
  const fit=()=>{ if (!pic.isConnected || pic.naturalHeight<=pic.naturalWidth) return;
    const [first,second]=story.querySelectorAll(".st-row"), side=first.querySelector(".side");
    first.classList.add("tall"); side.append(second.querySelector(".st-text"), second.querySelector(".plate-loc")); second.remove(); };
  if (pic.complete) fit(); else pic.addEventListener("load", fit, { once:true });
}

// ---------- adding photographs to a published project (administrators, projects stored in Supabase) ----------
// The captions are the administrator's words (from the author); nothing here is generated.
const canAddPhotos = p => isAdmin && p.uploaded && !!sb;
const addPhotosBox = p => `<section class="addph" id="addPh" aria-label="Add photographs">
    ${p.imgs ? "" : `<p class="addph-empty"><strong>No photographs yet.</strong> Add the author's photographs with a caption for each. They show here, on the map card and in New entries.</p>`}
    <div class="addph-rows" id="addPhRows"></div>
    <div class="addph-acts"><button type="button" class="addph-pick" id="addPhPick"><svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>${p.imgs ? "Add more photos" : "Add photos"}</button>
      <button type="button" class="addph-save" id="addPhSave" hidden></button><button type="button" class="addph-cancel" id="addPhCancel" hidden>Cancel</button>
      <input type="file" id="addPhIn" accept="image/*" multiple hidden></div>
    <p class="addph-msg" id="addPhMsg" role="status"></p></section>`;
function wireAddPhotos(p){
  if (!document.getElementById("addPh")) return;
  const input=$("addPhIn"), rowsEl=$("addPhRows"), save=$("addPhSave"), cancel=$("addPhCancel"), msg=$("addPhMsg");
  let picked=[];
  const sync=()=>{ save.hidden=cancel.hidden=!picked.length; save.textContent=`Save ${picked.length} photo${picked.length===1?"":"s"}`; };
  $("addPhPick").onclick=()=>input.click();
  input.onchange=()=>{
    for (const file of input.files){
      if (!file.type.startsWith("image/")) continue;
      const url=URL.createObjectURL(file), row=document.createElement("div");
      row.className="addph-row";
      row.innerHTML=`<img src="${url}" alt=""><label><span class="lbl">Caption <i>optional</i></span><textarea rows="3" placeholder="What the photograph shows, as the author describes it"></textarea></label><button type="button" class="rm">Remove</button>`;
      row.querySelector(".rm").setAttribute("aria-label", `Remove ${file.name}`);
      const item={ file, url, row }; picked.push(item);
      row.querySelector(".rm").onclick=()=>{ URL.revokeObjectURL(url); row.remove(); picked=picked.filter(x=>x!==item); sync(); };
      rowsEl.append(row);
    }
    input.value=""; msg.textContent=""; sync();
    rowsEl.lastElementChild?.querySelector("textarea")?.focus();
  };
  cancel.onclick=()=>{ picked.forEach(x=>URL.revokeObjectURL(x.url)); picked=[]; rowsEl.innerHTML=""; msg.textContent=""; sync(); };
  save.onclick=async()=>{
    const { data:{ session } } = await charterAuth.getSession();
    if (!session){ msg.textContent="Adding photos needs an administrator sign-in. Sign in at the top of the upload page (+ Upload project), then save again."; return; }
    save.disabled=cancel.disabled=$("addPhPick").disabled=true; msg.textContent="";
    try {
      const id=+p.id.slice(1);
      const { data:cur, error:readErr } = await sb.from("projects").select("images,captions,document_url").eq("id",id).single();
      if (readErr) throw readErr;
      const old=cur.images ?? [];
      // keep the new files beside the project's existing ones
      const known=[...old, cur.document_url].find(u=>u && u.includes("/project-files/"));
      const folder=known?.match(/\/project-files\/([^/]+)\//)?.[1] || crypto.randomUUID();
      const stamp=Date.now(), urls=[], caps=[];
      for (const [i,x] of picked.entries()){
        save.textContent=`Uploading photo ${i+1} of ${picked.length}…`;
        const path=`${folder}/added-${stamp}-${i+1}.jpg`;
        const { error } = await sb.storage.from(SB_BUCKET).upload(path, await shrinkImage(x.file), { contentType:"image/jpeg" });
        if (error) throw error;
        urls.push(sb.storage.from(SB_BUCKET).getPublicUrl(path).data.publicUrl);
        caps.push(x.row.querySelector("textarea").value.trim());
      }
      const captions=[...(cur.captions ?? [])].slice(0, old.length);
      while (captions.length<old.length) captions.push("");
      save.textContent="Saving…";
      const { data:done, error } = await sb.from("projects").update({ images:[...old, ...urls], captions:[...captions, ...caps] }).eq("id",id).select("id");
      if (error) throw error;
      if (!done?.length) throw new Error("this account is not allowed to edit projects");
      const n=picked.length; picked.forEach(x=>URL.revokeObjectURL(x.url)); picked=[];
      await loadFromSupabase();
      openStory(PROJECTS.find(x=>x.id===p.id) || p);
      $("addPhMsg").textContent=`Added ${n} photo${n===1?"":"s"}.`;
      story.querySelector(".grid")?.scrollIntoView({ block:"start", behavior:"smooth" });
    } catch (err){
      msg.textContent=`The photos were not saved: ${err.message || err}.`;
      save.disabled=cancel.disabled=$("addPhPick").disabled=false; sync();
    }
  };
}
// Full-screen photo viewer: arrows or swipe-free buttons to move, Esc to close.
const lbEl=document.getElementById("lb"); let lbState={p:null,i:0};
function openLb(p,i){ rememberFocus("lb"); lbState={p,i}; lbEl.hidden=false; showLb(); document.getElementById("lbClose").focus(); }
function showLb(){ const {p,i}=lbState, n=p.imgs;
  const im=document.getElementById("lbImg"); im.classList.add("loading"); im.onload=im.onerror=()=>im.classList.remove("loading"); im.src=imgFull(p,i); im.alt=`Photograph ${i+1} from ${p.title}`;
  document.getElementById("lbCount").textContent=`${i+1} of ${n}, ${p.author}`;
  document.getElementById("lbCap").textContent=p.caps?.[i] ?? "";
  document.getElementById("lbPrev").disabled=i===0; document.getElementById("lbNext").disabled=i===n-1; }
function stepLb(d){ const n=lbState.p.imgs, i=lbState.i+d; if (i<0 || i>=n) return; lbState.i=i; showLb(); }
function closeLb(){ lbEl.hidden=true; restoreFocus("lb"); }
document.getElementById("lbClose").onclick=closeLb;
document.getElementById("lbPrev").onclick=()=>stepLb(-1);
document.getElementById("lbNext").onclick=()=>stepLb(1);
lbEl.addEventListener("click",e=>{ if (e.target===lbEl || e.target.tagName==="FIGURE") closeLb(); });
addEventListener("keydown",e=>{ if (lbEl.hidden) return; if (e.key==="ArrowLeft") stepLb(-1); if (e.key==="ArrowRight") stepLb(1); });
// Live: PostGIS ST_DWithin via GET /api/projects/near. Offline: the same great-circle distance computed here.
async function loadNearby(p){
  const el=document.getElementById("nearby"); let rows;
  try {
    if (!apiLive) throw new Error("offline");
    const r=await fetch(`${API_BASE}/api/projects/near?lat=${p.lat}&lng=${p.lng}&km=2000`);
    if (!r.ok) throw new Error(r.status);
    rows=(await r.json()).map(x=>({p:fromApi(x), km:x.distance_km}));
  } catch {
    rows=PROJECTS.map(x=>({p:x, km:d3.geoDistance([p.lng,p.lat],[x.lng,x.lat])*6371})).filter(x=>x.km<=2000).sort((a,b)=>a.km-b.km);
  }
  rows=rows.filter(x=>x.p.id!==p.id);
  if (!document.getElementById("nearby")) return;
  el.innerHTML = rows.length ? rows.map(x=>`<button type="button" data-id="${x.p.id}">${esc(x.p.title)}<span>${Math.round(x.km).toLocaleString()} km</span></button>`).join("")
    : '<p class="quiet">No other projects within 2,000 km yet.</p>';
  el.onclick=e=>{ const b=e.target.closest("button"); if(!b) return; const d=items.find(i=>i.p.id===b.dataset.id);
    closeStory(); if (d) select(d); };
}
function closeStory(){ story.hidden=true; syncHeader(); draw(); restoreFocus("story"); }
addEventListener("keydown",e=>{ if(e.key==="Escape"){ if(document.body.classList.contains("locked")) return; if(!lbEl.hidden) closeLb(); else if(picking) endPick(); else if(!profileEl.hidden) closeProfile(); else if(!adminEl.hidden) $("adminClose").click(); else if(!story.hidden) closeStory(); else if(!sitePg.hidden) closeSitePage(); else if(!card.hidden) closeCard(); else if(innerWidth<=760 && !panel.classList.contains("closed")) setPanel(false); }});

