// Satellite imagery under the map: NASA's Blue Marble (public domain, NASA Visible Earth), drawn by WebGL.
// Each screen pixel is turned back into a longitude and latitude with the same projection d3 uses (orthographic,
// Mercator or Equal Earth, with the same rotation, scale and centre), so borders, labels and pins drawn on the
// canvas above stay exactly on top of the imagery. Outside the globe the shader paints black space with stars.
// Without WebGL, or until the picture has loaded, render.js draws the vector map instead.
const EARTH_IMG="https://cdn.jsdelivr.net/npm/three-globe@2.41.12/example/img/earth-blue-marble.jpg";
const earthCanvas=document.getElementById("earth");
let earthGL=null, earthProg=null, earthReady=false, earthU={};

(function initEarth(){
  const gl = earthCanvas && earthCanvas.getContext("webgl",{ alpha:true, premultipliedAlpha:true, antialias:false });
  if (!gl) return;
  const deriv=!!gl.getExtension("OES_standard_derivatives");
  const vs=`attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;
  const fs=`${deriv ? "#extension GL_OES_standard_derivatives : enable\n#define DERIV 1" : ""}
precision highp float;
uniform sampler2D tex;
uniform float dpr, hpx, k, mode;        // device pixel ratio, canvas height in device px, d3 scale, 0 globe 1 mercator 2 equal earth
uniform vec2 tr;                        // d3 translate (CSS px)
uniform vec3 rot;                       // d3 rotate, radians
const float PI=3.14159265359;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }  // no sin(): stays random at large pixel numbers
vec4 space(vec2 c){
  if (mode>0.5) return vec4(0.);
  // single-pixel stars of different brightness, fixed to the screen
  vec2 cell=floor(gl_FragCoord.xy/max(1.,floor(dpr)));
  float h=hash(cell), s=0.;
  if (h>0.9982){ float b=hash(cell+7.1); s=0.25+0.75*b*b*b; }
  vec3 col=vec3(0.008,0.012,0.024)+s*vec3(0.85,0.9,1.);
  return vec4(col,1.);
}
void main(){
  vec2 c=vec2(gl_FragCoord.x, hpx-gl_FragCoord.y)/dpr;      // CSS px, origin top left, like d3
  float x=(c.x-tr.x)/k, y=-(c.y-tr.y)/k;
  float lam, phi, edge=1.;
  if (mode<0.5){
    float r2=x*x+y*y;
    if (r2>=1.){ gl_FragColor=space(c); return; }
    edge=clamp((1.-sqrt(r2))*k*dpr+.5,0.,1.);                // soft one-pixel limb
    phi=asin(y); lam=atan(x, sqrt(1.-r2));
    // undo d3's rotation (phi and gamma first, then lambda), as d3-geo rotation.invert does
    float cp=cos(phi), X=cos(lam)*cp, Y=sin(lam)*cp, Z=sin(phi);
    float cdp=cos(rot.y), sdp=sin(rot.y), cdg=cos(rot.z), sdg=sin(rot.z);
    float kk=Z*cdg-Y*sdg;
    lam=atan(Y*cdg+Z*sdg, X*cdp+kk*sdp);
    phi=asin(clamp(kk*cdp-X*sdp,-1.,1.));
  } else if (mode<1.5){
    lam=x; phi=2.*atan(exp(y))-PI/2.;
    if (abs(lam)>PI){ gl_FragColor=vec4(0.); return; }
  } else {
    const float A1=1.340264, A2=-0.081106, A3=0.000893, A4=0.003796, M=0.8660254;
    float l=y, l2=l*l, l6=l2*l2*l2;
    for (int i=0;i<12;i++){
      l2=l*l; l6=l2*l2*l2;
      float fy=l*(A1+A2*l2+l6*(A3+A4*l2))-y, fpy=A1+3.*A2*l2+l6*(7.*A3+9.*A4*l2);
      l-=fy/fpy;
    }
    l2=l*l; l6=l2*l2*l2;
    lam=M*x*(A1+3.*A2*l2+l6*(7.*A3+9.*A4*l2))/cos(l);
    float s=sin(l)/M;
    if (abs(lam)>PI || abs(s)>1.){ gl_FragColor=vec4(0.); return; }
    phi=asin(s);
  }
  lam-=rot.x;
  float u=lam/(2.*PI)+.5, v=.5-phi/PI;
#ifdef DERIV
  // pick whichever of two texture coordinates has no jump at the date line, so no seam shows there
  float u1=fract(u), u2=fract(u+.5)-.5;
  u = fwidth(u1)<=fwidth(u2)+1e-6 ? u1 : u2;
#else
  u=fract(u);
#endif
  vec3 col=texture2D(tex, vec2(u,v)).rgb;
  gl_FragColor=vec4(col*edge,edge);
}`;
  const sh=(type,src)=>{ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  try {
    const p=gl.createProgram();
    gl.attachShader(p,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    earthProg=p;
  } catch(e){ console.warn("Satellite map off:", e.message); return; }
  gl.useProgram(earthProg);
  const buf=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(earthProg,"p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  for (const n of ["tex","dpr","hpx","k","mode","tr","rot"]) earthU[n]=gl.getUniformLocation(earthProg,n);
  earthGL=gl;

  const img=new Image(); img.crossOrigin="anonymous";
  img.onload=()=>{
    // keep the picture within what this device's GPU accepts (phones may stop at 4096 or 2048 pixels)
    const max=Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    let src=img;
    if (img.width>max){ const c=document.createElement("canvas"); c.width=max; c.height=max/2; c.getContext("2d").drawImage(img,0,0,max,max/2); src=c; }
    const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const an=gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    earthReady=true; document.body.classList.add("satellite"); baseKey=null; draw();
  };
  img.onerror=()=>console.warn("Satellite map off: the imagery did not load");
  img.src=EARTH_IMG;
})();

function satelliteOn(){ return earthReady && globeStyle==="satellite"; }
// the classic style draws no imagery: empty the WebGL canvas so the stage background shows through
function clearEarth(){ const gl=earthGL; if (!gl) return; gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); }

function drawEarth(){
  const gl=earthGL; if (!gl || !earthReady) return;
  const w=Math.round(W*DPR), h=Math.round(H*DPR);
  if (earthCanvas.width!==w || earthCanvas.height!==h){ earthCanvas.width=w; earthCanvas.height=h; }
  gl.viewport(0,0,w,h); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
  const [tx,ty]=projection.translate(), r=projection.rotate().map(a=>a*Math.PI/180);
  gl.uniform1i(earthU.tex,0); gl.uniform1f(earthU.dpr,DPR); gl.uniform1f(earthU.hpx,h);
  gl.uniform1f(earthU.k,projection.scale()); gl.uniform1f(earthU.mode,state.proj==="globe" ? 0 : state.proj==="mercator" ? 1 : 2);
  gl.uniform2f(earthU.tr,tx,ty); gl.uniform3f(earthU.rot,r[0],r[1],r[2]);
  gl.drawArrays(gl.TRIANGLES,0,6);
}
