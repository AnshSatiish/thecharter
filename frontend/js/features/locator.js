// A drawn locator for projects without photographs (most theses): a small globe turned to the place of the work, with
// its pin. Drawn from the map's own Natural Earth outlines, so it adds nothing that is not in the project's record.
const fmtCoord = (lat,lng) => `${Math.abs(lat).toFixed(2)}° ${lat>=0 ? "N" : "S"}  ${Math.abs(lng).toFixed(2)}° ${lng>=0 ? "E" : "W"}`;
// w × h is the drawing box; r and (cx, cy) place the globe in it; tilt (degrees) lifts the pin above the globe's centre,
// for the cropped "rising globe" used in short frames.
function locatorSVG(p, { w=300, h=300, r=138, cx=w/2, cy=h/2, tilt=0 }={}){
  const proj=d3.geoOrthographic().scale(r).translate([cx,cy]).rotate([-p.lng, -p.lat+tilt]).clipAngle(90).precision(.4);
  const gp=d3.geoPath(proj); if (gp.digits) gp.digits(1);
  const [x,y]=proj([p.lng,p.lat]);
  return `<svg class="loc" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <circle class="l-sea" cx="${cx}" cy="${cy}" r="${r}"/><path class="l-grat" d="${gp(graticule)}"/>
    ${geoLo ? `<path class="l-land" d="${gp(geoLo.land)}"/>` : ""}<circle class="l-rim" cx="${cx}" cy="${cy}" r="${r}"/>
    <path class="l-sym sym-${p.cat}" d="${symPath(p.cat,1.15)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"/></svg>`;
}
