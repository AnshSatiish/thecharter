// Administrators, for the super administrator only (the project owner): approve or refuse requests for
// administrator access, add an existing account by email, suspend, restore or remove administrators.
// Supabase enforces every rule (supabase/migrations/004_super_admin.sql); this page only shows the buttons.
let isSuper=false;

async function refreshSuper(){
  isSuper=false;
  if (sb){
    const { data:{ session } } = await charterAuth.getSession();
    if (session){ const { data } = await sb.rpc("is_super_admin"); isSuper = data===true; }
  }
  $("supersOpen").hidden=!isSuper;
  $("supersBox").hidden=!isSuper;
  if (isSuper) renderAdministrators();
}

const ADM_STATUS={ super:"Super administrator", active:"Active", suspended:"Suspended", pending:"Waiting for approval" };

async function renderAdministrators(note=""){
  const box=$("supersList");
  if (!isSuper) { box.innerHTML=""; return; }
  box.innerHTML='<p class="meta">Loading…</p>';
  const { data, error } = await sb.rpc("admin_overview");
  if (error){ box.innerHTML=`<p class="pubmsg">${esc(admError(error))}</p>`; return; }
  const rows=data || [], requests=rows.filter(r=>r.kind==="request"), admins=rows.filter(r=>r.kind!=="request");
  const when=t=>t ? pdate(String(t).slice(0,10)) : "";
  const item=r=>{
    const isReq=r.kind==="request", label=ADM_STATUS[r.kind==="super" ? "super" : r.status] || r.status;
    const acts = r.kind==="super" ? "" : isReq
      ? `<button type="button" class="btn primary" data-adm="approve" data-user="${r.user_id}">Approve</button>
         <button type="button" class="btn danger" data-adm="refuse" data-user="${r.user_id}">Refuse</button>`
      : `${r.status==="active"
          ? `<button type="button" class="btn" data-adm="suspend" data-user="${r.user_id}">Suspend</button>`
          : `<button type="button" class="btn" data-adm="restore" data-user="${r.user_id}">Restore</button>`}
         <button type="button" class="btn danger" data-adm="remove" data-user="${r.user_id}" data-email="${esc(r.email)}">Remove</button>`;
    return `<li class="adm-row${r.status==="suspended" ? " off" : ""}"><div><strong>${esc(r.email)}</strong>
      <span class="adm-tag">${esc(label)}</span><div class="meta">${isReq ? "Asked" : "Since"} ${esc(when(r.since))}${r.reason ? ` · “${esc(r.reason)}”` : ""}</div></div>
      <div class="adm-acts">${acts}</div></li>`;
  };
  box.innerHTML=`${note ? `<p class="pubmsg" role="status">${esc(note)}</p>` : ""}
    <h3 class="adm-h">Requests for administrator access</h3>
    ${requests.length ? `<ul class="adm-list">${requests.map(item).join("")}</ul>` : '<p class="meta">No requests are waiting.</p>'}
    <h3 class="adm-h">Administrators</h3>
    <ul class="adm-list">${admins.map(item).join("")}</ul>`;
}

function admError(error){
  const m=String(error?.message || error || "");
  return m.includes("Only the super administrator") ? "Only the super administrator can do this." : m || "That did not work. Try again.";
}

$("supersList").addEventListener("click", async e=>{
  const b=e.target.closest("[data-adm]"); if (!b || !isSuper) return;
  const act=b.dataset.adm, user=b.dataset.user;
  if (act==="remove" && !confirm(`Remove ${b.dataset.email} as an administrator? They will no longer be able to publish or change anything.`)) return;
  const call={ approve:["admin_approve",{ p_user:user }], refuse:["admin_refuse",{ p_user:user }],
    suspend:["admin_set_status",{ p_user:user, p_status:"suspended" }], restore:["admin_set_status",{ p_user:user, p_status:"active" }],
    remove:["admin_remove",{ p_user:user }] }[act];
  b.disabled=true;
  const { error } = await sb.rpc(call[0], call[1]);
  const done={ approve:"Approved: the account is now an administrator.", refuse:"Request refused.", suspend:"Suspended: the account keeps its data but cannot change anything.",
    restore:"Restored: the account is an active administrator again.", remove:"Removed from the administrators." }[act];
  renderAdministrators(error ? admError(error) : done);
});

$("supersAdd").addEventListener("submit", async e=>{
  e.preventDefault();
  const email=$("supersEmail").value.trim(); if (!email || !isSuper) return;
  $("supersGo").disabled=true;
  const { error } = await sb.rpc("admin_add_by_email", { p_email:email });
  $("supersGo").disabled=false;
  if (!error) $("supersEmail").value="";
  renderAdministrators(error ? admError(error) : `${email} is now an administrator.`);
});

$("supersOpen").onclick=()=>{ if (adminEl.hidden) $("adminOpen").click(); $("supersBox").scrollIntoView({ block:"start" }); };

// Sign-in of an account that is not an administrator: offer to ask the super administrator for access.
function offerAdminRequest(status){
  const err=$("gErr");
  if (status==="pending"){ err.textContent="Your request for administrator access is waiting for the super administrator."; charterAuth.signOut(); return; }
  err.innerHTML=`${status==="refused" ? "Your earlier request was refused." : "This account is not an administrator."}
    <button type="button" class="linkbtn" id="gRequest">Ask for administrator access</button>`;
  $("gRequest").onclick=async()=>{
    $("gRequest").disabled=true;
    const { error } = await sb.rpc("request_admin_access", { p_reason:null });
    await charterAuth.signOut();
    err.textContent = error ? admError(error) : "Request sent. The super administrator will approve or refuse it; sign in again afterwards.";
  };
}
