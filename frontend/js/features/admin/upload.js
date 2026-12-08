// Admin upload form: PDF, photos and narration, author, suggestions, publishing to the backend.
// ---------- admin upload ----------
const adminEl=document.getElementById("admin");
const SAMPLE = {
  photos:["assets/projects/thumbs/p17_0.jpg","assets/projects/thumbs/p17_1.jpg","assets/projects/thumbs/p17_2.jpg","assets/projects/thumbs/p17_3.jpg"],
  author:"Cinthia Karina Baños Paredes", aff:"National School of Anthropology and History (ENAH)", web:"https://cinthiabanosphotography.com",
  title:"Toxo'o o tsui' kiee'n: Day of the Dead in the Mazatec Highlands of Oaxaca",
  desc:"The Day of the Dead celebration in the Sierra Mazateca territory is known as ·Tsui' kiee'n· or ·The Festival of the Sun·. It is the most significant celebration in Mazatec culture, representing ·Naxinandá·, which in their cosmogony means \"community.\" People who migrated return to reunite with their living and deceased relatives; the souls of their ancestors are represented in the ·Toxo'o· by the ·Huehuentones or chaxo o'·, who are the men and women of the earth's navel.",
};
const $=id=>document.getElementById(id);
let adminState={sample:false};
// Uploading (and the summary it drafts) is for computers only: phones view. A window narrowed to phone size closes it.
const PHONE=matchMedia("(max-width:760px)");
PHONE.addEventListener("change", e=>{ if (e.matches && !adminEl.hidden) $("adminClose").click(); });
$("adminOpen").onclick=()=>{ if (!adminEl.hidden || !isAdmin || PHONE.matches) return; rememberFocus("admin"); closePages(); drawer.classList.remove("open"); adminEl.hidden=false; syncHeader(); adminEl.scrollTop=0; syncHeader(); $("loadSample").focus(); };
$("adminClose").onclick=()=>{ adminEl.hidden=true; syncHeader(); draw(); restoreFocus("admin"); };

// One row per photo: the picture, and the narration the admin writes for it.
function addShot(src,file,caption=""){
  const row=document.createElement("div"); row.className="shotrow"; row._file=file || null; row._src=src;
  row.innerHTML=`<img src="${src}" alt="Photo to publish"><label class="fld">Narration for this photo<textarea placeholder="What is happening here? Who, where, when.">${esc(caption)}</textarea></label><button type="button" class="rm" aria-label="Remove this photo"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  $("thumbs").appendChild(row);
  return row;
}
$("thumbs").addEventListener("click",e=>{
  const b=e.target.closest(".rm");
  if (!b) return;
  const row=b.closest(".shotrow");
  if (row.dataset.pdfCandidate !== undefined) {
    const addButton=$(`pdfImageCandidates`).querySelector(`[data-index="${row.dataset.pdfCandidate}"]`);
    if (addButton) { addButton.disabled=false; addButton.textContent="Add to project photos"; }
  }
  row.remove();
});
function readFiles(files){ for (const f of files){ if(!f.type.startsWith("image/")) continue;
  const r=new FileReader(); r.onload=()=>addShot(r.result,f); r.readAsDataURL(f); } }

let pdfFile=null;
let extractedPdfImages=[];
function resetPdfImages(){
  document.querySelectorAll("#thumbs .shotrow[data-pdf-candidate]").forEach(row=>row.remove());
  extractedPdfImages=[];
  $("pdfImageCandidates").innerHTML="";
}
function renderPdfImages(images=[], skipped=0, truncated=false){
  extractedPdfImages=images;
  const box=$("pdfImageCandidates");
  const notes=[];
  if (!images.length) notes.push("No embedded photos could be extracted. Scanned pages or vector artwork may not appear as separate images.");
  if (skipped) notes.push(`${skipped} unreadable, duplicate, oversized, or unsupported image${skipped===1?" was":"s were"} omitted.`);
  if (truncated) notes.push("Showing only the first set of images within the extraction limits.");
  box.innerHTML=`<div class="pdfres"><p class="meta">${images.length
    ? "Images found in the PDF. Add only the ones you want; narrations remain yours to write."
    : ""} ${esc(notes.join(" "))}</p>
    ${images.length ? `<div class="pdf-image-grid">${images.map((image,index)=>`<div class="pdf-image-card">
      <img src="${image.data_url}" alt="Image from PDF page ${image.page}">
      <p class="meta">Page ${image.page}</p>
      <button class="btn" type="button" data-index="${index}">Add to project photos</button>
    </div>`).join("")}</div>` : ""}</div>`;
}
function pdfImageFile(candidate){
  const [header, encoded]=candidate.data_url.split(",",2);
  const contentType=header.match(/^data:(image\/[a-z0-9.+-]+);base64$/i)?.[1];
  if (!contentType || !encoded) throw new Error("The extracted PDF image has an invalid format.");
  const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
  return new File([bytes],candidate.filename,{type:contentType});
}
$("pdfImageCandidates").addEventListener("click",e=>{
  const button=e.target.closest("button[data-index]");
  if (!button) return;
  const index=Number(button.dataset.index), candidate=extractedPdfImages[index];
  if (!candidate) return;
  try {
    const file=pdfImageFile(candidate), row=addShot(candidate.data_url,file);
    row.dataset.pdfCandidate=String(index);
    button.disabled=true; button.textContent="Added to project photos";
  } catch(err) {
    $("pdfImageCandidates").insertAdjacentHTML("beforeend",`<p class="pubmsg" role="status">${esc(err.message)}</p>`);
  }
});
function setPdf(f){
  if (!f) return;
  if (f.type!=="application/pdf" && !/\.pdf$/i.test(f.name)) { $("pdfInfo").textContent="That file is not a PDF."; return; }
  resetPdfImages();
  pdfFile=f; $("pdfInfo").innerHTML=`<strong>${esc(f.name)}</strong> · ${fmtSize(f.size)}`; $("publish").disabled=false;
  if (apiLive || sb) showPdfSummaryChoice();   // live site without the backend: the draft is made in the browser
  else analysePdf(false);
}
// AI features carry one mark: the "Powered by AI" chip and a turning ring while the model works (css/ai.css).
const AI_CHIP=`<span class="ai-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8L2.5 17.5l1.8-.7z"/></svg>Powered by AI</span>`;
const aiWorking=step=>`<div class="ai-working" role="status" aria-live="polite"><div class="aw-head">${AI_CHIP}<span class="aw-step">${step}</span></div>
  <div class="aw-lines" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>`;
function showPdfSummaryChoice(){
  $("pdfOut").innerHTML=`<form id="pdfSummaryChoice" class="pdfres">
    <fieldset><legend>How should the summary be prepared?</legend>
      <label class="ai-opt"><input type="radio" name="summaryChoice" value="ai" required><span class="t">Draft one for me (you review and edit it)</span>${AI_CHIP}</label>
      <label><input type="radio" name="summaryChoice" value="manual" required> I’ll write it myself</label>
    </fieldset>
    <button class="btn" type="submit">Continue</button>
  </form>`;
  $("pdfSummaryChoice").onsubmit=e=>{
    e.preventDefault();
    const generateSummary=document.querySelector('input[name="summaryChoice"]:checked').value==="ai";
    analysePdf(generateSummary);
  };
}
async function analysePdf(generateSummary){
  const box=$("pdfOut");
  $("pdfImageCandidates").innerHTML='<p class="meta">Checking the PDF for embedded photos…</p>';
  if (!apiLive && sb) {   // live site: no backend, so the PDF is read and summarized in this browser (summarize-local.js)
    box.innerHTML=aiWorking("Reading the PDF and checking for photos…");
    const manual=note=>`<div class="pdfres"><p class="meta">${note}The PDF is stored with the project when you publish.</p>
      <label class="fld" for="pdfSummary">Summary<textarea id="pdfSummary" style="min-height:96px;line-height:1.45"></textarea></label></div>`;
    try {
      const { text, pages, images, imagesSkipped, imagesTruncated }=await localPdfText(pdfFile);
      renderPdfImages(images,imagesSkipped,imagesTruncated);
      if (!generateSummary) {
        box.innerHTML=manual(`${pages} page${pages===1?"":"s"} · ${text.length.toLocaleString()} characters of text · `);
        return;
      }
      let summary="", label="Summary", isAi=false;
      if (text.trim()){
        box.innerHTML=aiWorking("Drafting the summary…");
        try { const ai=await liveAiSummary(text); summary=ai.summary; isAi=true; label=`${AI_CHIP}<span>Draft by ${esc(ai.model.replace(/^openai\//,""))}. Review and edit before publishing.</span>`; }
        catch(err){ summary=localSummarize(text, 6);
          label=`The AI model could not be reached (${esc(String(err.message))}), so this is the extractive draft (TF-IDF and cosine similarity, made in your browser). Review and edit before publishing`; }
      }
      box.innerHTML=`<div class="pdfres"><p class="meta">${pages} page${pages===1?"":"s"} · ${text.length.toLocaleString()} characters of text</p>
        ${text.trim() ? "" : '<p class="pubmsg" style="margin:0">This PDF has no selectable text (it looks scanned), so there is nothing to summarize.</p>'}
        <label class="fld" for="pdfSummary"><span id="pdfSumLabel" class="${isAi?"ai-label":""}">${label}</span><textarea id="pdfSummary" class="${isAi?"ai-fresh":""}" style="min-height:96px;line-height:1.45">${esc(summary)}</textarea></label></div>`;
    } catch(err) {
      $("pdfImageCandidates").innerHTML=`<p class="pubmsg" role="status">PDF photo extraction could not complete (${esc(String(err.message))}). You can still add photos manually.</p>`;
      box.innerHTML=manual(`The PDF could not be read in this browser (${esc(String(err.message))}), so write the summary here. `);
    }
    return;
  }
  if (!apiLive) {
    $("pdfImageCandidates").innerHTML='<p class="meta">Start the backend to extract photos from a PDF. You can still add photos manually.</p>';
    box.innerHTML='<p class="placeholder-note" style="margin-top:12px">The backend is not running, so the PDF cannot be read or stored yet. Start it to get a summary and keywords.</p>';
    return;
  }
  box.innerHTML=`<p class="meta" style="margin-top:12px">${generateSummary?"Reading the PDF and drafting a summary…":"Reading the PDF and extracting keywords…"}</p>`;
  try {
    const fd=new FormData(); fd.append("file",pdfFile); fd.append("generate_summary",String(generateSummary));
    const r=await fetch(`${API_BASE}/api/ai/extract-pdf`,{method:"POST",headers:{"X-Admin-Token":DEV_ADMIN_TOKEN},body:fd});
    const o=await r.json().catch(()=>({}));
    if (!r.ok) throw new Error(typeof o.detail==="string" ? o.detail : r.status);
    renderPdfImages(o.images ?? [],o.images_skipped ?? 0,o.images_truncated ?? false);
    const summaryLabel=o.fallback ? "Extractive fallback summary, review and edit before publishing"
      : o.summary_method?.startsWith("ai:") ? `${AI_CHIP}<span>Draft by ${esc(o.summary_method.slice(3))}. Review and edit before publishing.</span>`
      : "Write a summary";
    box.innerHTML=`<div class="pdfres"><p class="meta">${o.pages} page${o.pages===1?"":"s"} · ${Number(o.characters).toLocaleString()} characters of text</p>
      ${o.has_text ? "" : '<p class="pubmsg" style="margin:0">This PDF has no selectable text (it looks scanned), so there is nothing to summarize or search.</p>'}
      <label class="fld" for="pdfSummary"><span id="pdfSumLabel" class="${o.summary_method?.startsWith("ai:")&&!o.fallback?"ai-label":""}">${summaryLabel}</span><textarea id="pdfSummary" class="${o.summary_method?.startsWith("ai:")&&!o.fallback?"ai-fresh":""}" style="min-height:96px;line-height:1.45">${esc(o.summary ?? "")}</textarea></label>
      <div class="fld">Keywords found in the document, click to remove<div class="tchips" id="pdfKw">${(o.keywords ?? []).map(k=>`<button type="button" aria-pressed="true">${esc(k)}</button>`).join("")}</div></div></div>`;
    $("pdfKw").onclick=e=>{ const b=e.target.closest("button"); if (b) b.setAttribute("aria-pressed", b.getAttribute("aria-pressed")!=="true"); };
  } catch(err) {
    $("pdfImageCandidates").innerHTML=`<p class="pubmsg" role="status">PDF photo extraction could not complete (${esc(String(err.message))}). You can still add photos manually.</p>`;
    box.innerHTML=`<p class="pubmsg">The PDF could not be read: ${esc(String(err.message))}</p>`;
  }
}
$("pdfFile").onchange=e=>setPdf(e.target.files[0]);
const pdfDrop=$("pdfDrop");
["dragenter","dragover"].forEach(ev=>pdfDrop.addEventListener(ev,e=>{ e.preventDefault(); pdfDrop.classList.add("over"); }));
["dragleave","drop"].forEach(ev=>pdfDrop.addEventListener(ev,e=>{ e.preventDefault(); pdfDrop.classList.remove("over"); }));
pdfDrop.addEventListener("drop",e=>setPdf(e.dataTransfer.files[0]));
$("files").onchange=e=>readFiles(e.target.files);
const drop=$("drop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add("over"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop",e=>readFiles(e.dataTransfer.files));

$("loadSample").onclick=()=>{
  $("thumbs").innerHTML=""; const caps17=PROJECTS.find(p=>p.id==="17")?.caps ?? [];
  SAMPLE.photos.forEach((s,i)=>addShot(s,null,caps17[i] ?? ""));
  $("aName").value=SAMPLE.author; $("aAff").value=SAMPLE.aff; $("aWeb").value=SAMPLE.web;
  $("tEn").value=SAMPLE.title; $("dEn").value=SAMPLE.desc;
  // The example's own details, filled in as an administrator would type them.
  $("catIn").value="anthropology"; $("locIn").value="Sierra Mazateca, Oaxaca, Mexico";
  $("latIn").value="18.1333"; $("lngIn").value="-96.8333"; $("dateIn").value="2022-10-27"; syncDraftPin(); setSdgPick(["SDG10","SDG11","SDG16"]);
  adminState={sample:true}; resetSugs();
};
["tEn","dEn"].forEach(id=>$(id).addEventListener("input",()=>{ adminState.sample=false; }));
function resetSugs(){ $("sugs").innerHTML='<p class="placeholder-note">Suggestions are drawn from your description. You accept, edit or reject each one.</p>'; }

// Keywords and a short summary drafted from the description by the backend.
$("suggest").onclick=async()=>{
  const title=$("tEn").value.trim(), desc=$("dEn").value.trim();
  if (!title && !desc) { $("sugs").innerHTML='<p class="pubmsg" style="margin:0">Add a title or description first.</p>'; return; }
  const b=$("suggest"); b.disabled=true; b.innerHTML='<span class="spin"></span>Reading';
  const done=()=>{ b.disabled=false; b.textContent="Suggest again"; };
  if (!apiLive) { $("sugs").innerHTML='<p class="placeholder-note">The backend is not running, so there is nothing to read your text yet.</p>'; done(); return; }
  try {
    const post=(path,body)=>fetch(API_BASE+path,{method:"POST",headers:{"Content-Type":"application/json","X-Admin-Token":DEV_ADMIN_TOKEN},body:JSON.stringify(body)}).then(r=>{ if(!r.ok) throw new Error(r.status); return r.json(); });
    const [kw,sm]=await Promise.all([post("/api/ai/keywords",{text:`${title}. ${desc}`,top_k:8}), post("/api/ai/summarize",{text:desc || title,max_sentences:2,method:"ai"})]);
    renderSugs([{k:"Keywords", type:"chips", v:kw.keywords ?? [], conf:"Extracted from your title and description", real:true},
                {k:"Preview summary", type:"text", v:sm.summary ?? "", conf: sm.fallback ? "Baseline summarizer: the most representative sentences of your description" : "AI draft from your description, edit before accepting", real:true}]);
  } catch(err) { $("sugs").innerHTML=`<p class="pubmsg" style="margin:0">Suggestions failed: ${esc(String(err.message))}</p>`; }
  done();
};
function renderSugs(list){
  $("sugs").innerHTML='<div class="sugs">'+list.map((s,i)=>{
    const v = s.type==="chips" ? `<div class="tchips">${s.v.map(x=>{ const m=s.k==="UN SDGs" && x.match(/SDG (\d+)/);
        return `<button type="button" aria-pressed="true" title="Click to remove"${m ? ` style="background:${SDGS[+m[1]][1]};color:#fff;border-color:transparent"` : ""}>${esc(x)}</button>`; }).join("")}</div>`
      : s.type==="text" ? `<textarea aria-label="${s.k}" style="color:var(--text);background:#fff;font:inherit;font-size:14px;border:1px solid var(--line);border-radius:6px;padding:8px;min-height:60px">${esc(s.v)}</textarea>`
      : `<strong>${esc(s.v)}</strong>`;
    return `<div class="sug" data-i="${i}"><span class="k">${s.k}</span><div class="v">${v}<span class="conf">${s.real ? "" : "Example score: "}${esc(s.conf)}</span></div>
      <div class="acts"><button type="button" class="ok">Accept</button><button type="button" class="no">Reject</button></div></div>`;}).join("")+'</div>';
}
$("sugs").addEventListener("click",e=>{
  const chip=e.target.closest(".tchips button"); if (chip){ chip.setAttribute("aria-pressed", chip.getAttribute("aria-pressed")!=="true"); return; }
  const row=e.target.closest(".sug"); if(!row) return;
  if (e.target.closest(".ok")) { row.classList.add("accepted"); row.classList.remove("rejected"); }
  if (e.target.closest(".no")) { row.classList.add("rejected"); row.classList.remove("accepted"); }
});
async function onPublish(){
  const lat=parseFloat($("latIn").value), lng=parseFloat($("lngIn").value);
  $("pubMsg").textContent="";
  if (!(Math.abs(lat)<=90 && Math.abs(lng)<=180)) { $("pubMsg").textContent="Add the coordinates first: type them under Place and date, or use Pick on globe."; return; }
  if (apiLive) return publishToApi(lat,lng);
  if (sb) return publishToSupabase(lat,lng);
  const pending=[...document.querySelectorAll(".sug:not(.accepted):not(.rejected)")].length;
  $("publishArea").innerHTML=`<div class="done"><h3>Approved (mockup)</h3>
    <p>With the backend running, this saves the project with its photos, narration and PDF and sends it to a curator for the blue mark. Nothing was saved here.${pending?` ${pending} suggestion${pending>1?"s were":" was"} left unreviewed.`:""}</p>
    <div class="done-acts"><button class="btn primary" type="button" id="toPin">${adminState.sample?"See it on the map":"Back to map"}</button><button class="btn" type="button" data-reset>Upload another</button></div></div>`;
  $("toPin").onclick=()=>{ adminEl.hidden=true; syncHeader();
    if (adminState.sample){ const d=items.find(x=>x.p.id==="17"); if(d) select(d); } };
}

const chipsOf = k => [...document.querySelectorAll(".sug")].filter(r=>r.querySelector(".k").textContent===k && !r.classList.contains("rejected"))
  .flatMap(r=>[...r.querySelectorAll('.tchips button[aria-pressed="true"]')].map(b=>b.textContent));
async function publishToApi(lat,lng){
  const btn=$("publish");
  if (!$("tEn").value.trim()) { $("pubMsg").textContent="Add a title under Title and description first."; return; }
  btn.disabled=true; btn.textContent="Saving…";
  const rows=[...document.querySelectorAll("#thumbs .shotrow")], pathRows=rows.filter(r=>!r._file), fileRows=rows.filter(r=>r._file);
  const summaryFromSugs=()=>{ const r=[...document.querySelectorAll(".sug")].find(x=>x.querySelector(".k").textContent==="Preview summary" && !x.classList.contains("rejected")); return r?.querySelector("textarea")?.value.trim(); };
  const body={
    title:$("tEn").value.trim(), description:$("dEn").value.trim() || $("pdfSummary")?.value.trim() || "",
    category:$("catIn").value, location_name:$("locIn").value.trim() || fmtLL(lat,lng), lat, lng,
    date:$("dateIn").value || new Date().toISOString().slice(0,10),
    keywords:[...new Set([...chipsOf("Keywords"), ...[...document.querySelectorAll('#pdfKw button[aria-pressed="true"]')].map(b=>b.textContent)])], sdgs:pickedSdgs(),
    images:pathRows.map(r=>r._src), captions:pathRows.map(r=>r.querySelector("textarea").value.trim()),
    summary:($("pdfSummary")?.value.trim()) || summaryFromSugs() || null,
    author_name:$("aName").value.trim() || "Unknown author", author_affiliation:$("aAff").value.trim() || "", author_website:$("aWeb").value.trim() || null,
  };
  try {
    const r=await fetch(`${API_BASE}/api/projects`,{method:"POST",headers:{"Content-Type":"application/json","X-Admin-Token":DEV_ADMIN_TOKEN},body:JSON.stringify(body)});
    const out=await r.json().catch(()=>({}));
    if (!r.ok) throw new Error(typeof out.detail==="string" ? out.detail : JSON.stringify(out.detail ?? r.status));
    const auth={"X-Admin-Token":DEV_ADMIN_TOKEN}, problems=[];
    if (fileRows.length){
      const fd=new FormData(); fileRows.forEach(r=>{ fd.append("files",r._file); fd.append("captions",r.querySelector("textarea").value.trim()); });
      const r2=await fetch(`${API_BASE}/api/projects/${out.id}/images`,{method:"POST",headers:auth,body:fd});
      if (!r2.ok) problems.push("the photos");
    }
    if (pdfFile){
      const fd=new FormData(); fd.append("file",pdfFile); fd.append("title",body.title);
      fd.append("summary",$("pdfSummary")?.value.trim() ?? "");
      const r3=await fetch(`${API_BASE}/api/projects/${out.id}/documents`,{method:"POST",headers:auth,body:fd});
      if (!r3.ok) problems.push("the PDF");
    }
    await loadFromApi();
    const saved=[fileRows.length ? `${fileRows.length} photo${fileRows.length>1?"s":""} with narration` : "", pdfFile ? "the PDF" : ""].filter(Boolean).join(" and ");
    $("publishArea").innerHTML=`<div class="done"><h3>Saved as project #${out.id}</h3>
      <p>It's in the database at ${fmtLL(lat,lng)} and shows on the map as curation pending until a curator verifies it.${saved && !problems.length ? ` Stored ${saved}.` : ""}${problems.length ? ` The project was saved, but ${problems.join(" and ")} could not be uploaded.` : ""}</p>
      <div class="done-acts"><button class="btn primary" type="button" id="toPin">See it on the map</button><button class="btn" type="button" data-reset>Upload another</button></div></div>`;
    $("toPin").onclick=()=>{ adminEl.hidden=true; syncHeader(); draftPin=null; const d=items.find(x=>x.p.id===String(out.id)); if(d) select(d); else placePins(); };
  } catch(err) {
    btn.disabled=false; btn.textContent="Approve and publish";
    $("pubMsg").textContent=`The API didn't save it: ${err.message}. Check the backend is running on ${API_BASE}.`;
  }
}


// ---------- the form's own state: section ticks, what is still needed, the publish checklist, a fresh form ----------
const PUBLISH_HTML=`<ul class="up-checks" id="upChecks"></ul>
  <p class="up-pubnote">The project is saved with its photos, narration and PDF, then goes to a curator for the blue verified mark.</p>
  <button class="btn primary up-go" type="button" id="publish">Approve and publish</button>
  <p class="pubmsg" id="pubMsg" role="alert"></p>`;
const coordsOk=()=>{ const lat=parseFloat($("latIn").value), lng=parseFloat($("lngIn").value); return Math.abs(lat)<=90 && Math.abs(lng)<=180; };
const SECTION_DONE={
  doc:()=>!!pdfFile, photos:()=>$("thumbs").children.length>0, author:()=>!!$("aName").value.trim(),
  text:()=>!!($("tEn").value.trim() && $("dEn").value.trim()), place:()=>coordsOk(), sugs:()=>!!document.querySelector(".sug.accepted"),
};
const CHECK_IC='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function updateProgress(){
  const sugsOn=!!apiLive; $("up-sugs").hidden=!sugsOn; $("upRailSugs").hidden=!sugsOn;
  document.querySelectorAll("#upRail a").forEach(a=>a.classList.toggle("is-done", !!SECTION_DONE[a.dataset.sec]?.()));
  const title=!!$("tEn").value.trim(), place=coordsOk(), photos=$("thumbs").children.length;
  const need=[!title && "a title", !place && "coordinates"].filter(Boolean);
  $("upNeed").textContent = need.length ? `Still needed to publish: ${need.join(" and ")}.` : "Ready to publish.";
  $("upNeed").classList.toggle("ready", !need.length);
  const ul=$("upChecks"); if (!ul) return;
  ul.innerHTML=[["Title", title, true], ["Coordinates", place, true], ["Document", !!pdfFile, false],
    [photos ? `Photographs (${photos})` : "Photographs", photos>0, false], ["Author", !!$("aName").value.trim(), false]]
    .map(([k,ok,req])=>`<li class="${ok ? "ok" : req ? "req" : "opt"}">${ok ? CHECK_IC : '<span class="ring" aria-hidden="true"></span>'}<span>${k}</span><em>${ok ? "" : req ? "required" : "optional"}</em></li>`).join("");
}
function resetUpload(){
  pdfFile=null; $("pdfFile").value=""; $("files").value=""; $("pdfInfo").innerHTML=""; $("pdfOut").innerHTML="";
  $("pdfDrop").classList.remove("has-file"); $("thumbs").innerHTML="";
  ["aName","aAff","aWeb","aScholar","tEn","dEn","locIn","dateIn","latIn","lngIn"].forEach(id=>{ $(id).value=""; });
  $("catIn").selectedIndex=0; setSdgPick([]); syncDraftPin(); $("locCheck").hidden=true;
  adminState={sample:false}; resetSugs(); $("publishArea").innerHTML=PUBLISH_HTML; updateProgress();
  adminEl.scrollTop=0; $("loadSample").focus();
}
$("publishArea").innerHTML=PUBLISH_HTML;
$("publishArea").addEventListener("click",e=>{ if (e.target.closest("#publish")) onPublish(); else if (e.target.closest("[data-reset]")) resetUpload(); });
["input","change"].forEach(ev=>adminEl.addEventListener(ev, updateProgress));
new MutationObserver(updateProgress).observe($("thumbs"), { childList:true });
setInterval(()=>{ if (!adminEl.hidden) updateProgress(); }, 1000);   // values set from the globe picker
$("upRail").addEventListener("click",e=>{ const a=e.target.closest("a"); if (!a) return; e.preventDefault();
  const sec=document.querySelector(a.getAttribute("href")); if (!sec) return;
  sec.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block:"start" });
  sec.querySelector("input:not([type=file]),textarea,select,button")?.focus({ preventScroll:true }); });
// the rail marks the section in view
const railSpy=new IntersectionObserver(entries=>{ for (const en of entries) if (en.isIntersecting){
    document.querySelectorAll("#upRail a").forEach(a=>a.toggleAttribute("aria-current", a.getAttribute("href")==="#"+en.target.id)); } },
  { root:adminEl, rootMargin:"-20% 0px -70% 0px" });
document.querySelectorAll(".up-sec[id^='up-']").forEach(sec=>railSpy.observe(sec));
updateProgress();
