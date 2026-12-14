// UC6: institutions and members (FR16, FR17). Administrators verify institutions, approve people who are not from a
// verified institution, and suspend, restore or remove any member. Supabase enforces every rule and records who
// decided and when (supabase/migrations/005_institutions_members.sql); this file only shows the forms and buttons.
// Nothing here uses AI, and the lists start empty: every institution and member is a real request or an
// administrator's entry.

// ---------- at the sign-in screen ----------
let reqEmail="";
// true = let this email in. A verified institution's email enters at once; anyone else asks an administrator.
// open = config.js lets students in without approval: only a suspended or refused member is still kept out.
async function memberGate(email, open){
  if (!sb || window.CHARTER_MEMBER_APPROVAL===false) return true;
  $("gSubmit").disabled=true;
  const { data, error } = await sb.rpc("member_gate", { p_email:email });
  $("gSubmit").disabled=false;
  if (error) return true;   // 005 not run on this database yet: sign-in works as before
  const r=data?.[0] || { status:"none" }, err=$("gErr");
  if (r.status==="approved" || (open && (r.status==="none" || r.status==="pending"))) return true;
  if (r.status==="pending"){ err.textContent="Your request is waiting for an administrator. You can sign in once it is approved."; return false; }
  if (r.status==="suspended"){ err.textContent=`This membership is suspended${r.reason ? `: ${r.reason}` : "."} Contact The Charter if you think this is a mistake.`; return false; }
  if (r.status==="refused"){
    err.innerHTML=`Your request was refused${r.reason ? `: ${esc(r.reason)}` : "."} <button type="button" class="linkbtn" id="gAgain">Send a new request</button>`;
    $("gAgain").onclick=()=>showMemberRequest(email); return false;
  }
  showMemberRequest(email); return false;
}
function showMemberRequest(email){
  reqEmail=email; $("rqErr").textContent="";
  $("gReqSub").textContent=`${email} is not from a verified institution yet. Tell us who you are and an administrator will approve or refuse your request.`;
  showGateView("gReq");
}
function gateNotice(text){
  showGateView("gSignin"); $("gErr").textContent="";
  let ok=$("gOk"); if (!ok){ ok=document.createElement("p"); ok.className="gok"; ok.id="gOk"; ok.setAttribute("role","status"); $("gErr").before(ok); }
  ok.textContent=text; ok.hidden=false;
}
$("gate").addEventListener("click", e=>{ if (e.target.closest("[data-gate-back]")){ showGateView("gSignin"); $("gErr").textContent=""; } });
$("gReq").addEventListener("submit", async e=>{
  e.preventDefault();
  const name=$("rqName").value.trim(), link=$("rqLinks").value.trim();
  if (!name){ $("rqErr").textContent="Add your name."; return $("rqName").focus(); }
  if (link && !/^https?:\/\/\S+$/i.test(link)){ $("rqErr").textContent="The link must start with https://"; return $("rqLinks").focus(); }
  $("rqGo").disabled=true; $("rqErr").textContent="";
  const { data, error } = await sb.rpc("member_request", { p_email:reqEmail, p_name:name, p_role:$("rqRole").value,
    p_affiliation:$("rqAff").value.trim(), p_links:link || null, p_note:null });
  $("rqGo").disabled=false;
  if (error){ $("rqErr").textContent=error.message || "That did not work. Try again."; return; }
  if (data==="approved") return gateNotice("Your email is already approved. Enter the map.");
  gateNotice(`Request sent. An administrator will approve or refuse it; sign in again with ${reqEmail} afterwards.`);
});
$("rqInst").onclick=()=>{
  const domain=reqEmail.split("@")[1] || "";
  $("inDomain").value=domain; if (!$("inContact").value) $("inContact").value=$("rqName").value.trim();
  $("inErr").textContent=""; showGateView("gInst");
};
$("gInst").addEventListener("submit", async e=>{
  e.preventDefault();
  const v=id=>$(id).value.trim(), miss=["inName","inDomain","inWeb","inCountry","inContact"].find(id=>!v(id));
  if (miss){ $("inErr").textContent="Fill in every field."; return $(miss).focus(); }
  if (!/^https?:\/\/\S+$/i.test(v("inWeb"))){ $("inErr").textContent="The website must start with https://"; return $("inWeb").focus(); }
  $("inGo").disabled=true; $("inErr").textContent="";
  const { data, error } = await sb.rpc("institution_request", { p_name:v("inName"), p_country:v("inCountry"), p_website:v("inWeb"),
    p_domain:v("inDomain"), p_contact_name:v("inContact"), p_contact_email:reqEmail || null, p_description:null });
  $("inGo").disabled=false;
  if (error){ $("inErr").textContent=error.message || "That did not work. Try again."; return; }
  gateNotice(data==="already requested"
    ? `${v("inDomain")} is already waiting for verification. Once an administrator verifies it, sign in with your email.`
    : `Sent. An administrator will check that ${v("inName")} owns ${v("inDomain")}. Once it is verified, everyone with that email domain can sign in.`);
});

// ---------- the administrators' page ----------
PAGES.members={ title:"Institutions and members", lede:"Decide who can use the library: verify institutions, approve people outside them, and suspend, restore or remove any member." };
let m6={ tab:"institutions", filter:"pending", inst:null, mem:null, err:null, note:"", editing:null, asking:null };
const M6_ROLE={ student:"Student", researcher:"Researcher", faculty:"Faculty member", journalist:"Journalist", other:"Other" };
const M6_INST={ pending:"Waiting for verification", verified:"Verified", suspended:"Suspended", refused:"Refused" };
const M6_MEM={ pending:"Waiting", approved:"Approved", suspended:"Suspended", refused:"Refused" };
const m6when = t => t ? pdate(String(t).slice(0,10)) : "";
const m6by = r => r.decided_at ? ` · ${r.status==="pending" ? "Reviewed" : M6_INST[r.status] || M6_MEM[r.status]} ${r.decided_by ? `by ${esc(r.decided_by)} ` : ""}on ${esc(m6when(r.decided_at))}` : "";

function membersHTML(){
  if (!isAdmin) return pageShell("members", emptyBox("Administrators only", "Sign in as an administrator to manage institutions and members."));
  const I=m6.inst || [], M=m6.mem || [];
  const stats=`<dl class="sp-stats"><div><dt>Institutions waiting</dt><dd>${I.filter(i=>i.status==="pending").length}</dd></div>
    <div><dt>Verified institutions</dt><dd>${I.filter(i=>i.status==="verified").length}</dd></div>
    <div><dt>Members waiting</dt><dd>${M.filter(m=>m.status==="pending").length}</dd></div>
    <div><dt>Approved members</dt><dd>${M.filter(m=>m.status==="approved").length}</dd></div></dl>`;
  return pageShell("members", `<div id="m6Body"><p class="meta">Loading…</p></div>`, stats);
}
async function loadMembers(note){
  if (note!==undefined) m6.note=note;
  if (!sb || !isAdmin) return;
  const { data:{ session } } = await charterAuth.getSession();
  if (!session){ m6.err="signin"; return paintMembers(); }
  const [a,b]=await Promise.all([sb.rpc("uc6_institutions"), sb.rpc("uc6_members")]);
  const e=a.error || b.error;
  m6.err = !e ? null : /does not exist|schema cache|could not find/i.test(e.message || "") ? "missing" : /administrator/i.test(e.message || "") ? "notadmin" : e.message;
  m6.inst=a.data || []; m6.mem=b.data || [];
  if (curPage==="members"){ const keep=sitePg.scrollTop; renderSitePage(); sitePg.scrollTop=keep; }
}
function paintMembers(){
  const box=sitePg.querySelector("#m6Body"); if (!box || curPage!=="members") return;
  if (m6.err==="signin"){ box.innerHTML=`<p class="sp-note">Managing members changes who can use the library, so it needs your administrator sign-in. <button type="button" class="btn" data-m6="signin">Sign in on the upload page</button></p>`; return; }
  if (m6.err==="missing"){ box.innerHTML='<p class="sp-note">Institutions and members are not set up in Supabase yet. Run <code>supabase/migrations/005_institutions_members.sql</code> once in the Supabase SQL editor, then reload this page.</p>'; return; }
  if (m6.err==="notadmin"){ box.innerHTML='<p class="sp-note">This account is signed in but is not an active administrator, so Supabase refuses the lists.</p>'; return; }
  if (m6.err){ box.innerHTML=`<p class="sp-note">${esc(m6.err)}</p>`; return; }
  const I=m6.inst, M=m6.mem; if (!I || !M) return;   // still loading
  const tabs=`<div class="chipbar" role="group" aria-label="Show"><button type="button" data-m6tab="institutions" aria-pressed="${m6.tab==="institutions"}">Institutions<span>${I.length}</span></button>
    <button type="button" data-m6tab="members" aria-pressed="${m6.tab==="members"}">Members<span>${M.length}</span></button></div>`;
  box.innerHTML=`${m6.note ? `<p class="m6-note" role="status">${esc(m6.note)}</p>` : ""}${tabs}${m6.tab==="institutions" ? institutionsHTML(I) : membersListHTML(M)}`;
}
function instForm(i){
  const v=k=>esc(i?.[k] ?? "");
  return `<form class="sp-form m6-form" data-m6form="${i ? i.id : "new"}">
    <div class="row2"><label class="fld">Name<input name="name" required maxlength="200" value="${v("name")}"></label>
      <label class="fld">Email domain<input name="domain" required maxlength="100" placeholder="university.edu" value="${v("email_domain")}"></label></div>
    <div class="row2"><label class="fld">Website<input name="website" type="url" placeholder="https://" value="${v("website")}"></label>
      <label class="fld">Country<input name="country" maxlength="100" value="${v("country")}"></label></div>
    <label class="fld">Logo address (optional)<input name="logo" type="url" placeholder="https://" value="${v("logo_url")}"></label>
    <label class="fld">Description (optional)<textarea name="description" rows="2" maxlength="1000">${v("description")}</textarea></label>
    <p class="msg" role="alert"></p>
    <div class="m6-acts"><button type="submit" class="btn primary">${i ? "Save the profile" : "Add as verified"}</button><button type="button" class="btn" data-m6="cancel">Cancel</button></div></form>`;
}
function reasonBox(kind,id,act){
  const label={ refuse: kind==="m" ? "Reason for refusing (they see it when they try to sign in)" : "Reason for refusing (kept on record)", suspend:"Reason for suspending (optional)" }[act];
  return `<form class="m6-ask" data-m6ask="${kind}:${id}:${act}"><label class="fld">${label}<input name="reason" maxlength="500" ${act==="refuse" ? "required" : ""}></label>
    <div class="m6-acts"><button type="submit" class="btn ${act==="refuse" ? "danger" : ""}">${act==="refuse" ? "Refuse" : "Suspend"}</button><button type="button" class="btn" data-m6="cancel">Cancel</button></div></form>`;
}
function institutionsHTML(I){
  const row=i=>{
    if (m6.editing===`i:${i.id}`) return `<li class="m6-row">${instForm(i)}</li>`;
    const web=safeUrl(i.website), asking=m6.asking?.startsWith(`i:${i.id}:`);
    const acts = i.status==="pending" ? `<button type="button" class="btn primary" data-m6="i-verify" data-id="${i.id}">Verify</button><button type="button" class="btn danger" data-m6="i-refuse" data-id="${i.id}">Refuse</button>`
      : i.status==="verified" ? `<button type="button" class="btn" data-m6="i-edit" data-id="${i.id}">Edit profile</button><button type="button" class="btn" data-m6="i-suspend" data-id="${i.id}">Suspend</button>`
      : i.status==="suspended" ? `<button type="button" class="btn" data-m6="i-verify" data-id="${i.id}">Restore</button><button type="button" class="btn" data-m6="i-edit" data-id="${i.id}">Edit profile</button>`
      : `<button type="button" class="btn" data-m6="i-verify" data-id="${i.id}">Verify after all</button>`;
    return `<li class="m6-row${i.status==="suspended" || i.status==="refused" ? " off" : ""}"><div class="m6-main">
      <div class="m6-t">${i.logo_url && safeUrl(i.logo_url) ? `<img class="m6-logo" src="${esc(i.logo_url)}" alt="">` : ""}<strong>${esc(i.name)}</strong><span class="m6-tag ${i.status}">${M6_INST[i.status]}</span></div>
      <div class="meta">@${esc(i.email_domain)}${i.country ? ` · ${esc(i.country)}` : ""}${web ? ` · <a href="${esc(web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\//,""))}</a>` : ""}${i.status==="verified" || i.status==="suspended" ? ` · ${i.members} member${i.members==1?"":"s"}` : ""}</div>
      ${i.contact_name || i.contact_email ? `<div class="meta">Contact: ${esc([i.contact_name,i.contact_email].filter(Boolean).join(", "))}</div>` : ""}
      ${i.description ? `<p class="m6-desc">${esc(i.description)}</p>` : ""}
      <div class="meta">Asked on ${esc(m6when(i.requested_at))}${m6by(i)}${i.reason ? ` · “${esc(i.reason)}”` : ""}</div>
      ${i.status==="pending" ? `<p class="m6-check">Before verifying, check on its official website that the institution exists and owns <b>${esc(i.email_domain)}</b>.</p>` : ""}
      ${asking ? reasonBox("i", i.id, m6.asking.split(":")[2]) : ""}</div>
      ${asking ? "" : `<div class="m6-acts">${acts}</div>`}</li>`;
  };
  const pend=I.filter(i=>i.status==="pending"), rest=I.filter(i=>i.status!=="pending");
  return `<div class="sp-toolbar"><span class="meta">A verified institution's email domain lets its people sign in without asking.</span>${m6.editing==="i:new" ? "" : '<button type="button" class="btn primary" data-m6="i-new">Add an institution</button>'}</div>
    ${m6.editing==="i:new" ? instForm(null) : ""}
    <section><h2 class="sp-h2">Waiting for verification</h2>${pend.length ? `<ul class="m6-list">${pend.map(row).join("")}</ul>` : '<p class="meta">No institution is waiting.</p>'}</section>
    <section><h2 class="sp-h2">Institutions</h2>${rest.length ? `<ul class="m6-list">${rest.map(row).join("")}</ul>` : '<p class="meta">None yet. Verify a request above, or add one.</p>'}</section>`;
}
function membersListHTML(M){
  const groups={ pending:M.filter(m=>m.status==="pending"), institutional:M.filter(m=>m.status==="approved" && m.kind==="institutional"),
    individual:M.filter(m=>m.status==="approved" && m.kind==="individual"), suspended:M.filter(m=>m.status==="suspended"), refused:M.filter(m=>m.status==="refused") };
  const names={ pending:"Waiting for approval", institutional:"Institutional members", individual:"Individual members", suspended:"Suspended", refused:"Refused" };
  if (!groups[m6.filter]) m6.filter="pending";
  const chips=Object.keys(groups).map(k=>`<button type="button" data-m6f="${k}" aria-pressed="${m6.filter===k}">${names[k]}<span>${groups[k].length}</span></button>`).join("");
  const row=m=>{
    const asking=m6.asking?.startsWith(`m:${m.id}:`), link=safeUrl(m.links);
    const acts = m.status==="pending" ? `<button type="button" class="btn primary" data-m6="m-approve" data-id="${m.id}">Approve</button><button type="button" class="btn danger" data-m6="m-refuse" data-id="${m.id}">Refuse</button>`
      : m.status==="approved" ? `<button type="button" class="btn" data-m6="m-suspend" data-id="${m.id}">Suspend</button><button type="button" class="btn danger" data-m6="m-remove" data-id="${m.id}" data-email="${esc(m.email)}">Remove</button>`
      : m.status==="suspended" ? `<button type="button" class="btn" data-m6="m-approve" data-id="${m.id}">Restore</button><button type="button" class="btn danger" data-m6="m-remove" data-id="${m.id}" data-email="${esc(m.email)}">Remove</button>`
      : `<button type="button" class="btn" data-m6="m-approve" data-id="${m.id}">Approve after all</button><button type="button" class="btn danger" data-m6="m-remove" data-id="${m.id}" data-email="${esc(m.email)}">Remove</button>`;
    return `<li class="m6-row${m.status==="suspended" || m.status==="refused" ? " off" : ""}"><div class="m6-main">
      <div class="m6-t"><strong>${esc(m.name || m.email)}</strong><span class="m6-tag ${m.kind==="institutional" ? "verified" : "indiv"}">${m.kind==="institutional" ? esc(m.institution || "Institutional") : "Individual"}</span>${m6.filter==="pending" || m.status==="approved" ? "" : `<span class="m6-tag ${m.status}">${M6_MEM[m.status]}</span>`}</div>
      <div class="meta">${m.name ? `${esc(m.email)} · ` : ""}${[M6_ROLE[m.role], m.affiliation].filter(Boolean).map(esc).join(" · ") || "Joined through the institution's email domain"}</div>
      ${link ? `<div class="meta"><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link.replace(/^https?:\/\//,""))}</a></div>` : ""}
      <div class="meta">Asked on ${esc(m6when(m.requested_at))}${m6by(m)}${m.reason ? ` · “${esc(m.reason)}”` : ""}</div>
      ${asking ? reasonBox("m", m.id, m6.asking.split(":")[2]) : ""}</div>
      ${asking ? "" : `<div class="m6-acts">${acts}</div>`}</li>`;
  };
  const list=groups[m6.filter];
  return `<div class="chipbar m6-sub" role="group" aria-label="Members">${chips}</div>
    ${list.length ? `<ul class="m6-list">${list.map(row).join("")}</ul>`
      : `<p class="meta">${m6.filter==="pending" ? "No request is waiting. People from a verified institution join on their own; requests from anyone else appear here." : "Nobody here."}</p>`}`;
}
async function m6call(fn, args, done){
  const { error } = await sb.rpc(fn, args);
  m6.asking=null; m6.editing=null;
  await loadMembers(error ? (error.message || "That did not work.") : done);
}
sitePg.addEventListener("click", async e=>{
  if (curPage!=="members") return;
  const tab=e.target.closest("[data-m6tab]"); if (tab){ m6.tab=tab.dataset.m6tab; m6.note=""; m6.asking=m6.editing=null; return paintMembers(); }
  const f=e.target.closest("[data-m6f]"); if (f){ m6.filter=f.dataset.m6f; m6.note=""; m6.asking=null; return paintMembers(); }
  const b=e.target.closest("[data-m6]"); if (!b) return;
  const act=b.dataset.m6, id=+b.dataset.id, inst=m6.inst?.find(i=>i.id==id), mem=m6.mem?.find(m=>m.id==id);
  if (act==="signin"){ closeSitePage(); $("adminOpen").click(); setTimeout(()=>$("sbAuth")?.scrollIntoView({ block:"center" }), 300); return; }
  if (act==="cancel"){ m6.asking=m6.editing=null; return paintMembers(); }
  if (act==="i-new"){ m6.editing="i:new"; m6.note=""; paintMembers(); return sitePg.querySelector('[data-m6form="new"] input')?.focus(); }
  if (act==="i-edit"){ m6.editing=`i:${id}`; m6.asking=null; paintMembers(); return sitePg.querySelector(`[data-m6form="${id}"] input`)?.focus(); }
  if (act==="i-refuse" || act==="i-suspend" || act==="m-refuse" || act==="m-suspend"){
    m6.asking=`${act[0]}:${id}:${act.slice(2)}`; m6.editing=null; paintMembers(); return sitePg.querySelector(".m6-ask input")?.focus();
  }
  b.disabled=true;
  if (act==="i-verify") return m6call("institution_decide", { p_id:id, p_status:"verified", p_reason:null },
    `${inst?.name} is verified. People with an email at ${inst?.email_domain} can now sign in, and anyone from it who was waiting has been approved.`);
  if (act==="m-approve") return m6call("member_decide", { p_id:id, p_status:"approved", p_reason:null }, `${mem?.name || mem?.email} is approved and can sign in.`);
  if (act==="m-remove"){
    if (!confirm(`Remove ${b.dataset.email}? Their membership is deleted and they would have to ask again.`)){ b.disabled=false; return; }
    return m6call("member_remove", { p_id:id }, `${b.dataset.email} was removed.`);
  }
});
sitePg.addEventListener("submit", async e=>{
  if (curPage!=="members") return;
  const ask=e.target.closest("[data-m6ask]"), form=e.target.closest("[data-m6form]");
  if (!ask && !form) return;
  e.preventDefault();
  if (ask){
    const [kind,id,act]=ask.dataset.m6ask.split(":"), reason=ask.elements.reason.value.trim();
    if (act==="refuse" && !reason) return ask.elements.reason.focus();
    ask.querySelector('[type="submit"]').disabled=true;
    const name = kind==="i" ? m6.inst.find(i=>i.id==id)?.name : (m => m?.name || m?.email)(m6.mem.find(m=>m.id==id));
    return kind==="i"
      ? m6call("institution_decide", { p_id:+id, p_status:act==="refuse" ? "refused" : "suspended", p_reason:reason || null },
          act==="refuse" ? `${name} was refused; its domain is not accepted.` : `${name} is suspended. Its members now wait for review as individual members.`)
      : m6call("member_decide", { p_id:+id, p_status:act==="refuse" ? "refused" : "suspended", p_reason:reason || null },
          act==="refuse" ? `${name} was refused.` : `${name} is suspended: they cannot sign in, and their data is kept.`);
  }
  const v=n=>(form.elements[n]?.value || "").trim(), msg=form.querySelector(".msg"), id=form.dataset.m6form;
  if (v("website") && !safeUrl(v("website"))) { msg.textContent="The website must start with https://"; return; }
  if (v("logo") && !safeUrl(v("logo"))) { msg.textContent="The logo address must start with https://"; return; }
  form.querySelector('[type="submit"]').disabled=true;
  const { error } = await sb.rpc("institution_save", { p_id:id==="new" ? null : +id, p_name:v("name"), p_country:v("country"), p_website:v("website"),
    p_domain:v("domain"), p_logo_url:v("logo"), p_description:v("description") });
  if (error){ msg.textContent=error.message || "It was not saved."; form.querySelector('[type="submit"]').disabled=false; return; }
  m6.editing=null;
  loadMembers(id==="new" ? `${v("name")} was added as verified.` : `${v("name")}'s profile was saved.`);
});
// opened from the profile (administrators only), not the header
function openMembers(){ m6.note=""; m6.inst=m6.mem=null; m6.asking=m6.editing=null; openSitePage("members"); }

// ---------- the public side: verified institutions on the Community page ----------
async function loadVerifiedInstitutions(){
  const box=sitePg.querySelector("#verInst"); if (!box || !sb) return;
  const { data, error } = await sb.rpc("public_institutions");
  if (error || !data?.length || curPage!=="community") return;
  box.innerHTML=`<h2 class="sp-h2">Verified institutions</h2><ul class="vinst">${data.map(i=>{ const web=safeUrl(i.website);
    return `<li>${i.logo_url && safeUrl(i.logo_url) ? `<img src="${esc(i.logo_url)}" alt="">` : `<span class="vi-mark" aria-hidden="true">${esc(initials(i.name))}</span>`}
      <div><strong>${esc(i.name)}</strong><span>${[i.country, `${i.members} member${i.members==1?"":"s"}`].filter(Boolean).map(esc).join(" · ")}</span>
      ${i.description ? `<p>${esc(i.description)}</p>` : ""}${web ? `<a href="${esc(web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\//,""))}</a>` : ""}</div></li>`; }).join("")}</ul>`;
  box.hidden=false;
}

// A remembered sign-in is checked again on each visit: a member who was suspended, refused or removed
// since then is signed out and sees why (or the request form). Runs on load, once auth.js has defined the session helpers.
addEventListener("load", async ()=>{
  const s=readSession();
  if (!sb || !s?.email || s.role==="admin" || window.CHARTER_MEMBER_APPROVAL===false) return;
  const { data, error } = await sb.rpc("member_gate", { p_email:s.email });
  const st=data?.[0]?.status || "none";
  if (error || st==="approved" || (window.CHARTER_STUDENT_OPEN===true && (st==="none" || st==="pending"))) return;   // open entry: only the blocked are signed out
  signOut(); $("gEmail").value=s.email; memberGate(s.email);
});
