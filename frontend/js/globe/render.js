// The D3 globe: projection, sizing, land and borders, the draw loop's drawing step.
// ---------- globe ----------
const stage=document.getElementById("stage"), canvas=document.getElementById("globe"), ctx=canvas.getContext("2d");
const svg=d3.select("#pins");
let W=0,H=0,DPR=1, projection=d3.geoOrthographic(), path;
// Country outlines come in two detail levels (Natural Earth 1:110m and 1:50m). The light one is drawn while the
// globe moves; the detailed one is drawn once the view is still and zoomed in, then reused from a cached copy.
let geoLo=null, geoHi=null, lastMove=0, baseKey=null, drawnHi=false;
let hiAllowed=!matchMedia("(pointer:coarse)").matches;   // phones keep the light outlines
const HI_ZOOM=1.8, baseCanvas=document.createElement("canvas");
const toGeo = world => ({ countries:topojson.feature(world,world.objects.countries).features,
  land:topojson.feature(world,world.objects.land), borders:topojson.mesh(world,world.objects.countries,(a,b)=>a!==b) });
const graticule=d3.geoGraticule10();
// Every colour of the map in one place, so the look can change without touching the drawing code. Two styles,
// switched under the map options (Satellite / Classic) and remembered on this device.
const GLOBE_STYLES = {
  // Satellite (earth.js draws NASA imagery underneath): a thin blue atmosphere, white labels with dark outlines,
  // faint white borders (yellow when the borders layer is on). Ocean and land colours are only used while the
  // imagery loads or where WebGL is missing.
  satellite:{
    atmosphere:"95,165,255", atmosphereAlpha:.55, atmosphereWide:false,
    ocean:["#1E5A93","#123F6E","#0A2547"], flatOcean:"#123F6E",
    graticule:"rgba(255,255,255,.06)",
    coastHalo:"rgba(120,190,230,.25)",
    land:["#4F6B3A","#5B7342","#6B7A48","#7D7650","#8A7D55","#56703F","#647A46","#9A8A62"],
    coast:"rgba(0,0,0,.25)", borders:"rgba(255,255,255,.32)", bordersOn:"#F5D547",
    light:"rgba(255,255,255,.05)", shade:"rgba(110,170,255,.22)", shadeStop:.72,
    placeFill:"#fff", placeInk:"#111", placeText:"#fff", placeHalo:"rgba(0,0,0,.6)",
    country:"rgba(255,255,255,.88)", countryHalo:"rgba(0,0,0,.5)",
    route:"#FF5A36",
  },
  // Classic: the first globe, warm tan and green land on a teal sea, ink labels with a paper halo like a printed atlas.
  classic:{
    atmosphere:"140,210,240", atmosphereAlpha:.45, atmosphereWide:true,
    ocean:["#4aa7b8","#23677f","#143f56"], flatOcean:"#1f5f77",
    graticule:"rgba(255,255,255,.08)",
    coastHalo:"rgba(150,222,214,.45)",
    land:["#F3CD8E","#EDB877","#E6A765","#F6DBA6","#DDB47C","#BFCB73","#A9BC62","#E9C27F"],
    coast:"rgba(120,80,40,.35)", borders:"rgba(255,255,255,.45)", bordersOn:"#2b1d12",
    light:"rgba(255,255,255,.14)", shade:"rgba(5,20,35,.42)", shadeStop:.6,
    placeFill:"rgba(251,246,236,.95)", placeInk:"#2a211a", placeText:"#2a211a", placeHalo:"rgba(251,246,236,.82)",
    country:"rgba(62,42,22,.58)", countryHalo:"rgba(0,0,0,0)",
    route:"#E64626",
  },
};
let globeStyle = (()=>{ try { return localStorage.getItem("charter.globeStyle")==="classic" ? "classic" : "satellite"; } catch { return "satellite"; } })();
var GLOBE = { ...GLOBE_STYLES[globeStyle] };
function syncGlobeStyleButtons(){
  document.querySelectorAll("[data-gstyle]").forEach(x=>x.setAttribute("aria-pressed", x.dataset.gstyle===globeStyle));
  document.body.classList.toggle("globe-classic", globeStyle==="classic");
}
function setGlobeStyle(name){
  globeStyle = name==="classic" ? "classic" : "satellite";
  Object.assign(GLOBE, GLOBE_STYLES[globeStyle]);
  try { localStorage.setItem("charter.globeStyle", globeStyle); } catch {}
  syncGlobeStyleButtons();
  if (typeof clearEarth==="function") clearEarth();
  baseKey=null; draw();
}
syncGlobeStyleButtons();
const hash = s => { let h=0; for (const c of String(s)) h=(h*31+c.charCodeAt(0))|0; return Math.abs(h); };

function resize(){
  const r=canvas.getBoundingClientRect(); W=r.width; H=r.height; DPR=Math.min(2,devicePixelRatio||1);
  canvas.width=W*DPR; canvas.height=H*DPR; draw();
}
const indexW = () => !document.body.classList.contains("locked") && W>760 && !panel.classList.contains("closed") ? panel.offsetWidth : 0;
const stripH = () => document.body.classList.contains("locked") ? 0 : document.getElementById("tools").offsetHeight;
function center(){
  // signed out: the globe sits to the left of the passport cover (above it on phones)
  if (document.body.classList.contains("locked")){
    if (W>860) return [W*0.33, H*0.5];
    // phones: the globe's centre sits at the sheet's top edge, so its upper half rises behind the card
    const top=document.querySelector(".pass").getBoundingClientRect().top;
    return [W/2, Math.max(Math.min(W,H)*0.42+28, top-4)];
  }
  const left=indexW(), header=stage.offsetTop;
  return [left+(W-left)/2, header+(H-header-stripH())/2];
}
function setupProjection(){
  const [cx,cy]=center();
  if (state.proj==="globe"){
    projection=d3.geoOrthographic().clipAngle(90).rotate(state.rot)
      .scale(Math.min(W-indexW(),H)*(W<=760 && H>W ? 0.47 : 0.42)*state.k).translate([cx,cy]).precision(0.4);  // upright phones: the globe fills the width
  } else if (state.proj==="mercator"){
    const s=Math.max((W-indexW())/(2*Math.PI), H/(2*Math.PI*0.72))*state.k*0.9;
    projection=d3.geoMercator().rotate([state.rot[0],0]).scale(s).translate([cx,cy+state.panY]);
  } else {
    const s=Math.min((W-indexW())/5.6, H/2.8)*state.k;
    projection=d3.geoEqualEarth().rotate([state.rot[0],0]).scale(s).translate([cx,cy+state.panY]);
  }
  path=d3.geoPath(projection, ctx);
}

let t0=performance.now();
function draw(){
  if (!W) return;
  setupProjection();
  const sat=typeof satelliteOn==="function" && satelliteOn();
  if (sat) drawEarth();
  const t=(performance.now()-t0)/1000;
  const globe = state.proj==="globe";
  const [cx,cy]=projection.translate(), r=projection.scale();
  const useHi = !!geoHi && hiAllowed && state.k>=HI_ZOOM && performance.now()-lastMove>220;
  const geo = useHi ? geoHi : geoLo;
  const key = useHi ? [sat,state.proj,state.rot[0].toFixed(3),state.rot[1].toFixed(3),state.k.toFixed(4),Math.round(state.panY),W,H,Math.round(cx),Math.round(cy),state.borders].join("|") : null;
  drawnHi = useHi;
  if (useHi && key===baseKey){
    // nothing moved since the detailed map was drawn: paint the saved copy
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,canvas.width,canvas.height); ctx.drawImage(baseCanvas,0,0);
    ctx.setTransform(DPR,0,0,DPR,0,0); ctx.save(); ctx.beginPath(); path({type:"Sphere"}); ctx.clip();
  } else {
  const started=performance.now();
  ctx.setTransform(DPR,0,0,DPR,0,0);
  ctx.clearRect(0,0,W,H);

  // atmosphere
  if (globe && GLOBE.atmosphereWide){
    // a soft glow around the whole disc (classic)
    const g=ctx.createRadialGradient(cx,cy,r*0.96,cx,cy,r*1.16);
    g.addColorStop(0,`rgba(${GLOBE.atmosphere},${GLOBE.atmosphereAlpha})`); g.addColorStop(1,`rgba(${GLOBE.atmosphere},0)`);
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(cx,cy,r*1.16,0,7); ctx.fill();
  } else if (globe){
    // a thin bright rim of air that fades quickly into space
    const g=ctx.createRadialGradient(cx,cy,r*0.985,cx,cy,r*1.09);
    g.addColorStop(0,`rgba(${GLOBE.atmosphere},${GLOBE.atmosphereAlpha})`); g.addColorStop(.35,`rgba(${GLOBE.atmosphere},${GLOBE.atmosphereAlpha*.35})`);
    g.addColorStop(1,`rgba(${GLOBE.atmosphere},0)`);
    // only the ring outside the disc: inside its inner circle a radial gradient would tint the whole globe
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(cx,cy,r*1.09,0,2*Math.PI); ctx.arc(cx,cy,r*0.985,0,2*Math.PI,true); ctx.fill("evenodd");
  }
  // ocean
  ctx.beginPath(); path({type:"Sphere"});
  if (sat){ /* the imagery underneath is the ocean */ }
  else if (globe){
    const g=ctx.createRadialGradient(cx-r*.35,cy-r*.4,r*.05,cx,cy,r);
    g.addColorStop(0,GLOBE.ocean[0]); g.addColorStop(.55,GLOBE.ocean[1]); g.addColorStop(1,GLOBE.ocean[2]);
    ctx.fillStyle=g;
  } else ctx.fillStyle=GLOBE.flatOcean;
  if (!sat) ctx.fill();
  ctx.save(); ctx.beginPath(); path({type:"Sphere"}); ctx.clip();

  if (!sat){ ctx.beginPath(); path(graticule); ctx.strokeStyle=GLOBE.graticule; ctx.lineWidth=.7; ctx.stroke(); }
  if (geo){
    if (!sat){
    // shallow-water halo around coasts
    ctx.beginPath(); path(geo.land); ctx.strokeStyle=GLOBE.coastHalo; ctx.lineWidth=Math.min(9,Math.max(4,5*Math.sqrt(state.k))); ctx.lineJoin="round"; ctx.stroke();
    for (const f of geo.countries){ ctx.beginPath(); path(f); ctx.fillStyle=GLOBE.land[hash(f.properties.name)%GLOBE.land.length]; ctx.fill(); }
    ctx.beginPath(); path(geo.land); ctx.strokeStyle=GLOBE.coast; ctx.lineWidth=.8; ctx.stroke();
    }
    ctx.beginPath(); path(geo.borders);
    if (state.borders){ ctx.strokeStyle=GLOBE.bordersOn; ctx.lineWidth=1.4; ctx.setLineDash([]); }
    else { ctx.strokeStyle=GLOBE.borders; ctx.lineWidth=.6; }
    ctx.stroke();
  }
  if (useHi){
    // keep a copy of the finished map so later redraws of the same view do not redraw 80,000 outline points
    baseCanvas.width=canvas.width; baseCanvas.height=canvas.height; baseCanvas.getContext("2d").drawImage(canvas,0,0); baseKey=key;
    if (performance.now()-started>900) hiAllowed=false;   // too slow on this device: stay on the light outlines
  }
  }
  ctx.restore();
  if (typeof drawRoute==="function") drawRoute();
  // limb shading + highlight for a 3D feel
  if (globe){
    // blue haze towards the edge of the disc, as the air thickens along the line of sight
    let g=ctx.createRadialGradient(cx-r*.3,cy-r*.35,r*.1,cx,cy,r);
    g.addColorStop(0,GLOBE.light); g.addColorStop(GLOBE.shadeStop,"rgba(255,255,255,0)"); g.addColorStop(1,GLOBE.shade);
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.fill();
  }
  drawPlaces();
  placePins();
}
