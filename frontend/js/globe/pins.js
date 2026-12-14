// Project and researcher pins.
// ---------- pins ----------
let items=[];
// A project with photographs shows its lead photograph as a small print with a point at the place, and its category
// symbol on the corner. A project without photographs (most theses) is the symbol alone, as on a printed map.
// Researchers are discs: dark for academics, orange for journalists.
const PR=17, PIN_Y=-27;
const pinColor = d => d.kind==="project" ? CATS[d.p.cat].color : (d.journalist ? "#F68B1F" : "#14212a");
const pinTitle = d => { const s=d.kind==="project" ? d.p.title : d.p.author; return s.length>46 ? s.slice(0,45).trimEnd()+"…" : s; };
const hasPhoto = d => d.kind==="project" && !!img(d.p);
function renderPins(){
  const sel=svg.selectAll("g.pin").data(items, d=>d.id);
  sel.exit().remove();
  const g=sel.enter().append("g").attr("class","pin").attr("tabindex",0).attr("role","button")
    .attr("aria-label",d=>d.kind==="project" ? `${d.p.title}, ${d.p.loc}` : `${d.p.author}, ${d.journalist?"journalist":"academic"}`)
    .on("click",(e,d)=>{ e.stopPropagation(); select(d); })
    .on("keydown",(e,d)=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); select(d);} });
  const b=g.append("g").attr("class","body");
  b.each(function(d){
    const el=d3.select(this), photo=hasPhoto(d), y=photo ? PIN_Y : 0;
    el.append("circle").attr("cy",y).attr("r",22).attr("fill","transparent");          // larger hit area
    if (photo){
      el.append("rect").attr("class","halo").attr("x",-PR-5).attr("y",y-PR-5).attr("width",2*PR+10).attr("height",2*PR+10);
      el.append("path").attr("class","frame").attr("d",`M${-PR-2},${y-PR-2}H${PR+2}V${y+PR+2}H5L0,0L-5,${y+PR+2}H${-PR-2}Z`);
      el.append("rect").attr("x",-PR).attr("y",y-PR).attr("width",2*PR).attr("height",2*PR).attr("fill","#33424a");
      el.append("image").attr("href",img(d.p)).attr("x",-PR).attr("y",y-PR).attr("width",2*PR).attr("height",2*PR).attr("preserveAspectRatio","xMidYMid slice");
      el.append("path").attr("class","sy").attr("d",symPath(d.p.cat,.92)).attr("transform",`translate(${PR+1},${y-PR-1})`).attr("fill",pinColor(d));
    } else {
      el.append("circle").attr("class","halo").attr("r",15);
      if (d.kind==="project") el.append("path").attr("class","sy").attr("d",symPath(d.p.cat,1.25)).attr("fill",pinColor(d));
      else el.append("circle").attr("class","sy").attr("r",8).attr("fill",pinColor(d));
    }
    // title on hover
    const tip=el.append("g").attr("class","tip").attr("transform",`translate(0,${photo ? y-PR-14 : -20})`);
    tip.append("rect").attr("height",24).attr("y",-17);
    const t=tip.append("text").attr("text-anchor","middle").text(pinTitle(d)).node(), w=(t.getComputedTextLength() || t.textContent.length*6.6)+18;
    tip.select("rect").attr("x",-w/2).attr("width",w);
  });
  placePins();
}
function placePins(){
  svg.selectAll("g.pin").each(function(d){
    const vis=isVisible([d.lng,d.lat]); const p=projection([d.lng,d.lat]);
    this.style.display = vis ? "" : "none";
    if (vis) this.setAttribute("transform",`translate(${p[0]},${p[1]})`);
    this.classList.toggle("active", state.selected===d.id);
  });
  if (typeof placeDraft==="function") placeDraft();
  positionCard();
}

