// The list in the index, and refresh(): recompute what is visible and redraw.
// ---------- the list ----------
function renderList(){
  const n=items.length, word=state.researchers ? `researcher${n===1?"":"s"}` : `project${n===1?"":"s"}`;
  document.getElementById("count").textContent=`${n} ${word}`;
  document.getElementById("drawerTitle").textContent=`${n} ${word}`;
  const list=document.getElementById("list");
  if (!items.length){ list.innerHTML = !state.q.trim() ? '<p class="empty">Nothing matches these filters. Clear a filter to see more.</p>'
      : !state.semantic ? '<p class="empty">No keyword matches. Try another word, or switch to “By meaning”.</p>'
      : apiLive && !currentSearch() ? '<p class="empty">Searching…</p>'
      : '<p class="empty">Nothing in the library is close to that. Try describing the topic another way.</p>'; return; }
  list.innerHTML=items.map((d,i)=>{ const p=d.p;
    const mark = d.kind==="project" ? catSym(p.cat) : `<span class="disc${d.journalist ? " journo" : ""}" aria-hidden="true"></span>`;
    const pic = d.kind==="project" && img(p) ? `<img class="th" src="${esc(img(p))}" alt="" loading="lazy">` : "";
    return `<button class="item" type="button" data-i="${i}">${mark}<span class="it"><b>${esc(d.kind==="project"?p.title:p.author)}</b>
      <span>${esc(d.kind==="project"?`${p.author}, ${p.year}`:(d.journalist?"Journalist":"Academic")+(p.aff ? `, ${p.aff}` : ""))}</span><span>${esc(p.loc)}</span>${d.why?`<span class="why">${esc(d.why.label)}</span>${d.why.passage?`<span class="whyq">${esc(d.why.passage)}</span>`:""}`:""}</span>${pic}</button>`;}).join("");
}
document.getElementById("list").addEventListener("click",e=>{ const b=e.target.closest(".item"); if(!b) return;
  if (innerWidth<=760) setPanel(false); select(items[+b.dataset.i]); });

function refresh(){
  items=visibleItems();
  if (card._d && !items.some(d=>d.id===card._d.id)) closeCard();
  renderPins(); renderList(); renderQStatus(); syncFilterState(); draw();
}

