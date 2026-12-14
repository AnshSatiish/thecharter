// UC3 in Supabase (FR8, FR9): the profile and stamps follow the member, the member directory, contacts, messages
// and the opportunities shelf on the profile. Tables and functions: supabase/migrations/006_profiles_contacts.sql.
// Until that migration runs (or for someone who is not an approved member), the profile keeps working from this
// browser alone, as before, and the network sections stay hidden.
const uc3 = { ok:null, err:null, synced:0, contacts:null, open:null, thread:null, dir:null, dirQ:"", dirRole:"", dirErr:null };
const uc3Missing = e => /does not exist|schema cache|could not find/i.test(e?.message || "");
async function uc3rpc(fn, args={}){
  if (!sb || !ME.email) return { error:{ message:"offline" } };
  return sb.rpc(fn, { p_email:ME.email, ...args });
}
function uc3Stamp(id, how, on){ if (uc3.ok!==false) uc3rpc("stamp_set", { p_project:String(id), p_how:how, p_on:on }); }
function uc3SaveProfile(p){ if (uc3.ok!==false) uc3rpc("profile_save", { p }); }
const PROFILE_FIELDS = ["given","surname","university","degree","field","based","bio","interests","listed","since"];
const profileOf = o => Object.fromEntries(PROFILE_FIELDS.map(k=>[k, o[k] ?? (k==="interests" ? [] : k==="listed" ? true : "")]));

// Fetches the member's profile and stamps. The database wins; what only this browser had is copied up once.
async function syncProfile(force){
  if (!sb || !ME.email || (!force && Date.now()-uc3.synced < 8000)) return paintNetwork();
  uc3.synced=Date.now();
  const email=ME.email, { data, error } = await uc3rpc("my_profile");
  if (email!==ME.email) return;
  if (error){ uc3.ok=false; uc3.err = uc3Missing(error) ? "missing" : error.message; return paintNetwork(); }
  uc3.ok=true; uc3.err=null;
  let changed=false;
  if (data.profile){
    const server=profileOf({ ...ME, ...Object.fromEntries(Object.entries(data.profile).filter(([,v])=>v!==null)) });
    if (JSON.stringify(server)!==JSON.stringify(profileOf(ME))){
      try { localStorage.setItem(PROFILE_KEY(email), JSON.stringify(server)); } catch {}
      changed=true;
    }
  } else await uc3rpc("profile_save", { p:profileOf(ME) });   // first visit: the passport as it stands joins the directory
  const server=data.stamps || [], local=[...readList("saved").map(s=>({...s, how:"saved"})), ...readList("uploads").map(s=>({...s, how:"uploaded"}))];
  if (!server.length && local.length){
    for (const s of local) if (s.how==="saved" || isAdmin) await uc3rpc("stamp_set", { p_project:String(s.id), p_how:s.how, p_on:true, p_date:s.on });
  } else {
    const pick=how=>server.filter(s=>s.how===how).map(s=>({ id:s.id, on:s.on }));
    const key=l=>JSON.stringify([...l].sort((a,b)=>String(a.id).localeCompare(String(b.id))));
    for (const how of ["saved","uploaded"]){
      const kind = how==="saved" ? "saved" : "uploads";
      if (key(pick(how))!==key(readList(kind))){ writeList(kind, pick(how)); changed=true; }
    }
  }
  if (changed){
    applyUser(email, isAdmin ? "admin" : "student");
    document.querySelectorAll("[data-save]").forEach(b=>{ const on=isSaved(b.dataset.save); b.setAttribute("aria-pressed", on); b.querySelector("span").textContent=saveLabel(on); });
    if (!profileEl.hidden){ const top=profileEl.scrollTop; profileEl.hidden=true; openProfile(); profileEl.scrollTop=top; return; }
  }
  paintNetwork();
}

// ---------- contacts and messages, on the profile ----------
async function loadContacts(){
  const { data, error } = await uc3rpc("my_contacts");
  uc3.contacts = error ? [] : data;
  if (uc3.open && !uc3.contacts.some(c=>c.member_id===uc3.open && c.state==="contact")) uc3.open=null;
}
async function loadThread(){
  if (!uc3.open) return;
  const { data, error } = await uc3rpc("messages_with", { p_member:uc3.open });
  uc3.thread = error ? [] : data;
}
const ago = t => { const d=new Date(t), s=(Date.now()-d)/1000;
  return s<60 ? "just now" : s<3600 ? `${Math.floor(s/60)} min ago` : s<86400 ? `${Math.floor(s/3600)} h ago` : fmtDate(d.toISOString().slice(0,10)); };
async function paintNetwork(reload){
  const box=$("ppNet"); if (!box || profileEl.hidden) return;
  if (!sb || uc3.ok===false){
    box.hidden = !(isAdmin && uc3.err==="missing");
    box.innerHTML = box.hidden ? "" : '<p class="sp-note">Contacts, messages and profiles kept across devices are not set up in Supabase yet. Run <code>supabase/migrations/006_profiles_contacts.sql</code> once in the Supabase SQL editor.</p>';
    return;
  }
  box.hidden=false;
  if (uc3.ok===null){ box.innerHTML='<div class="feat-h"><h2 id="netH">Contacts and messages</h2></div><p class="meta">Loading…</p>'; return; }
  if (reload || !uc3.contacts){ await loadContacts(); if (uc3.open) await loadThread(); }
  else if (uc3.open && !uc3.thread) await loadThread();
  if (profileEl.hidden) return;
  const C=uc3.contacts, asks=C.filter(c=>c.state==="asks you"), mine=C.filter(c=>c.state==="contact"), sent=C.filter(c=>c.state==="asked");
  const unread=mine.reduce((n,c)=>n+c.unread,0);
  const who=c=>`<span class="nc-mark" aria-hidden="true">${esc(initials(c.name))}</span><span class="nc-txt"><b>${esc(c.name)}</b><small>${esc(c.institution || "")}</small></span>`;
  const list = `<ul class="net-list">
    ${asks.map(c=>`<li class="nc ask">${who(c)}${c.note ? `<q>${esc(c.note)}</q>` : ""}<span class="nc-acts"><button type="button" class="btn primary" data-net="accept:${c.member_id}">Accept</button><button type="button" class="btn" data-net="decline:${c.member_id}">Decline</button></span></li>`).join("")}
    ${mine.map(c=>`<li><button type="button" class="nc${uc3.open===c.member_id ? " on" : ""}" data-net="open:${c.member_id}" aria-pressed="${uc3.open===c.member_id}">${who(c)}
        <span class="nc-last">${c.last_body ? `${c.last_mine ? "You: " : ""}${esc(c.last_body.slice(0,60))}` : "No messages yet"}</span>${c.unread ? `<span class="nc-badge" aria-label="${c.unread} unread">${c.unread}</span>` : ""}</button></li>`).join("")}
    ${sent.map(c=>`<li class="nc sent">${who(c)}<span class="nc-acts"><small>Request sent</small><button type="button" class="linkbtn" data-net="remove:${c.member_id}">Cancel</button></span></li>`).join("")}
  </ul>`;
  const o=mine.find(c=>c.member_id===uc3.open);
  const thread = o ? `<div class="th-h"><b>${esc(o.name)}</b><button type="button" class="linkbtn" data-net="remove:${o.member_id}">Remove contact</button></div>
      <ol class="th-msgs" id="thMsgs">${(uc3.thread || []).map(m=>`<li class="${m.mine ? "me" : "them"}"><p>${esc(m.body)}</p><time datetime="${m.sent_at}">${ago(m.sent_at)}${m.mine && m.read_at ? " · read" : ""}</time></li>`).join("")
        || '<li class="th-none">Say hello. Only the two of you can read this conversation.</li>'}</ol>
      <form class="th-send" id="thSend"><label class="sr-only" for="thBody">Message to ${esc(o.name)}</label><textarea id="thBody" rows="2" maxlength="2000" placeholder="Write a message" required></textarea><button type="submit" class="btn primary">Send</button></form>`
    : `<p class="th-empty">${mine.length ? "Pick a contact to read and write messages." : "Your contacts and your conversations with them appear here."}</p>`;
  box.innerHTML=`<div class="feat-h"><h2 id="netH">Contacts and messages${unread ? `<span class="nc-count" aria-label="${unread} unread">${unread}</span>` : ""}</h2><span><button type="button" class="linkbtn" data-net="find">Find members</button></span></div>
    ${C.length ? `<div class="net">${list}<div class="net-thread">${thread}</div></div>`
      : `<div class="net-empty"><p>No contacts yet. Find people by name, institution, field or interest in the member directory, and ask them to connect.</p><button type="button" class="btn" data-net="find">Open the member directory</button></div>`}`;
  const msgs=$("thMsgs"); if (msgs) msgs.scrollTop=msgs.scrollHeight;
}
profileEl.addEventListener("click", async e=>{
  const b=e.target.closest("[data-net]"); if (!b) return;
  const [act, id]=b.dataset.net.split(":"), n=+id;
  if (act==="find"){ closeProfile(); openSitePage("community"); return setTimeout(()=>$("dirQ")?.focus(), 50); }
  if (act==="open"){ uc3.open=n; uc3.thread=null; await loadThread(); return paintNetwork(true).then(()=>$("thBody")?.focus()); }
  if (act==="remove" && !confirm("Remove this contact? You can ask again later.")) return;
  b.disabled=true;
  const { error } = act==="accept" || act==="decline" ? await uc3rpc("contact_answer", { p_member:n, p_accept:act==="accept" })
                  : await uc3rpc("contact_remove", { p_member:n });
  if (error){ b.disabled=false; return alert(error.message); }
  if (act==="accept"){ uc3.open=n; uc3.thread=null; }
  if (act==="remove" && uc3.open===n) uc3.open=null;
  paintNetwork(true);
});
profileEl.addEventListener("submit", async e=>{
  if (e.target.id!=="thSend") return;
  e.preventDefault();
  const t=$("thBody"), body=t.value.trim(), btn=e.target.querySelector("button"); if (!body) return;
  btn.disabled=true;
  const { error } = await uc3rpc("message_send", { p_member:uc3.open, p_body:body });
  btn.disabled=false;
  if (error) return alert(`It was not sent: ${error.message}`);
  t.value=""; await loadThread(); paintNetwork(true).then(()=>$("thBody")?.focus());
});
profileEl.addEventListener("keydown", e=>{   // Enter sends, Shift+Enter starts a new line
  if (e.target.id==="thBody" && e.key==="Enter" && !e.shiftKey){ e.preventDefault(); e.target.form.requestSubmit(); }
});
// new messages arrive while the profile is open
setInterval(()=>{ if (uc3.ok && !profileEl.hidden && document.visibilityState==="visible" && document.activeElement?.id!=="thBody") paintNetwork(true); }, 20000);

// ---------- opportunities on the profile (FR9) ----------
async function loadOppsShelf(){
  const box=$("ppOpps"); if (!box || !sb) return;
  const today=new Date().toISOString().slice(0,10);
  const { data, error } = await sb.from("opportunities").select("*").or(`closes_on.is.null,closes_on.gte.${today}`)
    .order("closes_on",{ ascending:true, nullsFirst:false }).limit(3);
  if (error || profileEl.hidden || (!data.length && !isAdmin)) return;
  box.innerHTML=`<div class="feat-h"><h2>Opportunities</h2><span><button type="button" class="linkbtn" data-opps>${data.length ? "See all" : "Post one"}</button></span></div>
    ${data.length ? `<div class="oplist mini">${data.map(oppCard).join("")}</div>` : '<p class="pp-empty">No open opportunities. Post jobs, internships and calls on the Opportunities page.</p>'}`;
  box.hidden=false;
  box.querySelector("[data-opps]").onclick=()=>{ closeProfile(); openSitePage("opportunities"); };
}

// ---------- the member directory, on the Community page (FR8: member discovery and advanced search) ----------
const DIR_ROLES = { "":"Everyone", student:"Students", researcher:"Researchers", faculty:"Faculty", journalist:"Journalists" };
function directoryShellHTML(){
  return `<h2 class="sp-h2" id="dirH">Members</h2>
    <div class="dir-bar"><label class="dir-q"><span class="sr-only">Search members</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input type="search" id="dirQ" value="${esc(uc3.dirQ)}" placeholder="Search by name, institution, field or interest" autocomplete="off"></label>
      <div class="chipbar" role="group" aria-label="Role">${Object.entries(DIR_ROLES).map(([k,l])=>`<button type="button" data-dirrole="${k}" aria-pressed="${uc3.dirRole===k}">${l}</button>`).join("")}</div></div>
    <div id="dirList"><p class="meta">Loading…</p></div>`;
}
let dirTimer=0, dirSeq=0;
async function loadDirectory(){
  const box=sitePg.querySelector("#dirList"); if (!box) return;
  const sec=sitePg.querySelector("#mDir");
  if (!sb){ sec.hidden=true; return; }
  const seq=++dirSeq;
  const { data, error } = await uc3rpc("member_directory", { p_query:uc3.dirQ || null, p_role:uc3.dirRole || null });
  if (seq!==dirSeq || curPage!=="community") return;
  if (error){
    const missing=uc3Missing(error);
    sec.hidden = missing && !isAdmin;
    box.innerHTML = missing ? '<p class="sp-note">The member directory is not set up in Supabase yet. Run <code>supabase/migrations/006_profiles_contacts.sql</code> once in the Supabase SQL editor.</p>'
      : `<p class="sp-note">${esc(/approved/.test(error.message) ? "The member directory opens once your membership is approved." : /fetch|network/i.test(error.message) ? "The member list could not be loaded. Check your connection, then reload the page." : error.message)}</p>`;
    return;
  }
  sec.hidden=false; uc3.dir=data;
  const act=m => m.contact==="contact" ? `<button type="button" class="btn" data-dir="msg:${m.member_id}">Message</button>`
    : m.contact==="asks you" ? `<button type="button" class="btn primary" data-dir="accept:${m.member_id}">Accept their request</button>`
    : m.contact==="asked" ? `<button type="button" class="btn" disabled>Request sent</button>`
    : `<button type="button" class="btn primary" data-dir="ask:${m.member_id}">Ask to connect</button>`;
  box.innerHTML = data.length ? `<ul class="dir-grid">${data.map(m=>`<li class="dcard"><div class="dc-top"><span class="nc-mark" aria-hidden="true">${esc(initials(m.name))}</span>
      <div><h3>${esc(m.name)}</h3><p class="m">${[DIR_ROLES[m.role] ? cap(m.role) : "", m.institution].filter(Boolean).map(esc).join(" · ")}</p></div></div>
      ${m.field || m.based ? `<p class="m">${[m.field, m.based].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
      ${m.bio ? `<p class="dc-bio">${esc(m.bio)}</p>` : ""}
      ${m.interests?.length ? `<div class="tags">${m.interests.slice(0,5).map(x=>`<span>${esc(x)}</span>`).join("")}</div>` : ""}
      <div class="acts">${act(m)}</div></li>`).join("")}</ul>`
    : emptyBox(uc3.dirQ || uc3.dirRole ? "Nobody matches" : "No other members listed yet",
        uc3.dirQ || uc3.dirRole ? "Try fewer words, or another role." : "Members appear here once they join and keep “Show me in the member directory” ticked on their profile.");
}
sitePg.addEventListener("input", e=>{
  if (e.target.id!=="dirQ") return;
  uc3.dirQ=e.target.value; clearTimeout(dirTimer); dirTimer=setTimeout(loadDirectory, 250);
});
sitePg.addEventListener("click", async e=>{
  const r=e.target.closest("[data-dirrole]");
  if (r){ uc3.dirRole=r.dataset.dirrole; sitePg.querySelectorAll("[data-dirrole]").forEach(b=>b.setAttribute("aria-pressed", b===r)); return loadDirectory(); }
  const b=e.target.closest("[data-dir]"); if (!b) return;
  const [act, id]=b.dataset.dir.split(":"), n=+id;
  if (act==="msg"){ uc3.open=n; uc3.thread=null; uc3.contacts=null; closeSitePage(); openProfile(); return; }
  b.disabled=true;
  const { error } = await uc3rpc("contact_request", { p_member:n });   // asking someone who already asked you accepts them
  if (error){ b.disabled=false; return alert(error.message); }
  uc3.contacts=null; loadDirectory();
});

// signed in on another device or after a reload: bring the profile and stamps in
addEventListener("load", ()=>{ if (sb && ME.email) syncProfile(true); });
