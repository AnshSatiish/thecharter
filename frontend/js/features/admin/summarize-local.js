// Summary fallback in the browser, for the live site where there is no backend:
// read the PDF's text with pdf.js, then pick the highest-ranked sentences with TextRank (sentences are the nodes of a
// graph, joined by the words they share; PageRank scores them). Same method, stopwords and sentence rules as the backend's
// backend/api/app/ai/summarization/extractive.py and app/text/normalize.py, so both give the same summary.

const LOCAL_STOPWORDS = new Set(`a about above after again against all also am an and any are as at be because been before being below
between both but by can could did do does doing down during each few for from further had has have having he her
here hers him his how i if in into is it its just may me might more most must my no nor not of off on once only or
other our out over own same she should so some such than that the their them then there these they this those through
to too under until up upon us very was we were what when where which while who whom why will with would you your
one two many much new however within without across among per via`.split(/\s+/));
const LOCAL_WORD = /\p{L}+(?:['’-]\p{L}+)*/gu;
const LOCAL_SENTENCE_END = /(?<=[.!?…])["”’)\]]*\s+(?=["“‘(\[¿¡]*[A-ZÁÉÍÓÚÑÜ\d])/;

const LOCAL_LINE_END = /[.!?…:;,]["”’)\]]*$/, LOCAL_SENTENCE_DONE = /[.!?…]["”’)\]]*$/;
// A short line without closing punctuation is a heading (a PDF's title lines): give it its own block.
function localSeparateHeadings(text){
  const out=[];
  for (const line of String(text || "").split("\n")){
    out.push(line);
    const bare=line.trim();
    if (bare && !LOCAL_LINE_END.test(bare) && bare.split(/\s+/).length<=12) out.push("");
  }
  return out.join("\n");
}

function localSentences(text){
  const out=[];
  for (const block of String(text || "").split(/\n\s*\n/)){
    const flat=block.split(/\s+/).filter(Boolean).join(" ");
    for (const s of flat.split(LOCAL_SENTENCE_END)) if (s.trim()) out.push(s.trim());
  }
  return out;
}

// TextRank (Mihalcea and Tarau, 2004). Every sentence is a node; two sentences are joined by an edge weighted by the
// content words they share, divided by log(length) of each. PageRank then scores the nodes: a sentence ranks high when
// many high-ranking sentences resemble it. Returns the sentences and their indexes from highest to lowest score.
const TR_DAMPING=0.85, TR_MAX_ITERATIONS=100, TR_TOLERANCE=1e-6, TR_MIN_WORDS=3;
function localRanked(text){
  const sentences=localSentences(localSeparateHeadings(text)), n=sentences.length;
  // a sentence repeated word for word (e.g. in two photo captions) is ranked once, so copies cannot vote for each other
  const keys=sentences.map(s=>s.toLowerCase().split(/\s+/).filter(Boolean).join(" ")), first=new Map();
  keys.forEach((k,i)=>{ if (!first.has(k)) first.set(k,i); });
  const unique=sentences.map((_,i)=>i).filter(i=>first.get(keys[i])===i);
  const words=sentences.map(s=>new Set((s.match(LOCAL_WORD) || []).map(w=>w.toLowerCase()).filter(w=>w.length>2 && !LOCAL_STOPWORDS.has(w))));
  let complete=sentences.map(s=>LOCAL_SENTENCE_DONE.test(s));
  if (!complete.some(Boolean)) complete=complete.map(()=>true);   // notes without full stops: every line may be chosen
  const nodes=unique.filter(i=>complete[i] && words[i].size>=TR_MIN_WORDS);   // fragments take part in no edge, come last
  if (!nodes.length) return { sentences, order:unique };

  // Edges: only sentences sharing a word are joined, so pairs come from each word's list of sentences.
  const postings=new Map();
  for (const i of nodes) for (const w of words[i]){ let l=postings.get(w); if (!l) postings.set(w, l=[]); l.push(i); }
  const shared=new Map();
  for (const ids of postings.values())
    for (let a=0;a<ids.length;a++) for (let b=a+1;b<ids.length;b++){ const k=ids[a]*n+ids[b]; shared.set(k,(shared.get(k) || 0)+1); }
  const E=shared.size, ei=new Int32Array(E), ej=new Int32Array(E), ew=new Float64Array(E), logLen=new Float64Array(n);
  for (const i of nodes) logLen[i]=Math.log(words[i].size);
  let e=0;
  for (const [k,c] of shared){ const i=Math.floor(k/n), j=k-i*n; ei[e]=i; ej[e]=j; ew[e]=c/(logLen[i]+logLen[j]); e++; }

  // Weighted PageRank on the undirected graph: score = (1 - d) + d * sum(w_ji / out_j * score_j).
  const out=new Float64Array(n), isNode=new Uint8Array(n);
  for (e=0;e<E;e++){ out[ei[e]]+=ew[e]; out[ej[e]]+=ew[e]; }
  for (let i=0;i<n;i++) if (!out[i]) out[i]=1;
  let score=new Float64Array(n);
  for (const i of nodes){ isNode[i]=1; score[i]=1; }
  for (let it=0; it<TR_MAX_ITERATIONS; it++){
    const flow=new Float64Array(n), next=new Float64Array(n);
    for (e=0;e<E;e++){ const i=ei[e], j=ej[e], w=ew[e]; flow[j]+=w*score[i]/out[i]; flow[i]+=w*score[j]/out[j]; }
    let move=0;
    for (let i=0;i<n;i++){ if (isNode[i]) next[i]=(1-TR_DAMPING)+TR_DAMPING*flow[i]; move=Math.max(move, Math.abs(next[i]-score[i])); }
    score=next;
    if (move<TR_TOLERANCE) break;
  }
  const rounded=i=>Math.round(score[i]*1e9);   // equal scores (to 9 decimals) keep source order, as in the backend
  return { sentences, order:unique.slice().sort((i,j)=>rounded(j)-rounded(i) || i-j) };
}

function localSummarize(text, maxSentences=3){
  if (maxSentences<1) return "";
  const { sentences, order }=localRanked(text);
  if (sentences.length<=maxSentences) return sentences.join(" ");
  return order.slice(0,maxSentences).sort((i,j)=>i-j).map(i=>sentences[i]).join(" ");
}

// pdf.js (Mozilla, open source) is loaded only when an administrator asks for a draft.
const PDFJS="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
let pdfjsReady=null;
function loadPdfjs(){
  if (!pdfjsReady) pdfjsReady=new Promise((ok,fail)=>{
    const s=document.createElement("script"); s.src=PDFJS+"pdf.min.js";
    s.onload=()=>{ window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+"pdf.worker.min.js"; ok(window.pdfjsLib); };
    s.onerror=()=>{ pdfjsReady=null; fail(new Error("pdf.js could not be loaded")); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}
const LOCAL_PDF_IMAGE_LIMIT=8, LOCAL_PDF_IMAGE_ATTEMPT_LIMIT=64;
const LOCAL_PDF_IMAGE_BYTES_LIMIT=4*1024*1024, LOCAL_PDF_IMAGE_TOTAL_BYTES_LIMIT=12*1024*1024;
const LOCAL_PDF_IMAGE_PIXEL_LIMIT=20000000, LOCAL_PDF_IMAGE_MIN_SIDE=100;

function localPdfImagePixels(image,pdfjs){
  const {width,height,data,kind}=image;
  const pixelCount=width*height;
  if (!data || !width || !height || pixelCount>LOCAL_PDF_IMAGE_PIXEL_LIMIT) return null;
  if (data.length===pixelCount*4) return new Uint8ClampedArray(data);
  const rgba=new Uint8ClampedArray(pixelCount*4);
  if (kind===pdfjs.ImageKind.RGB_24BPP || data.length===pixelCount*3){
    for (let src=0,dst=0;src<data.length;src+=3,dst+=4){
      rgba[dst]=data[src]; rgba[dst+1]=data[src+1]; rgba[dst+2]=data[src+2]; rgba[dst+3]=255;
    }
    return rgba;
  }
  if (kind===pdfjs.ImageKind.GRAYSCALE_1BPP){
    const rowBytes=Math.ceil(width/8);
    for (let y=0;y<height;y++) for (let x=0;x<width;x++){
      const shade=(data[y*rowBytes+(x>>3)]>>(7-(x&7))&1)*255, offset=(y*width+x)*4;
      rgba[offset]=shade; rgba[offset+1]=shade; rgba[offset+2]=shade; rgba[offset+3]=255;
    }
    return rgba;
  }
  return null;
}

function localPdfImageDataUrl(image,pdfjs){
  const width=Number(image.width), height=Number(image.height);
  if (!width || !height || width<LOCAL_PDF_IMAGE_MIN_SIDE || height<LOCAL_PDF_IMAGE_MIN_SIDE
      || width*height>LOCAL_PDF_IMAGE_PIXEL_LIMIT) return null;
  const scale=Math.min(1,2400/Math.max(width,height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(width*scale)); canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext("2d");
  if (!ctx) throw new Error("The browser could not create an image preview.");
  if (image.bitmap){
    ctx.drawImage(image.bitmap,0,0,canvas.width,canvas.height);
  } else {
    const pixels=localPdfImagePixels(image,pdfjs);
    if (!pixels) return null;
    if (scale===1) ctx.putImageData(new ImageData(pixels,width,height),0,0);
    else {
      const source=document.createElement("canvas");
      source.width=width; source.height=height;
      const sourceContext=source.getContext("2d");
      if (!sourceContext) throw new Error("The browser could not prepare an image preview.");
      sourceContext.putImageData(new ImageData(pixels,width,height),0,0);
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      source.width=0; source.height=0;
    }
  }
  const result=canvas.toDataURL("image/jpeg",0.88);
  canvas.width=0; canvas.height=0;
  const encodedBytes=Math.ceil((result.length-result.indexOf(",")-1)*3/4);
  return encodedBytes<=LOCAL_PDF_IMAGE_BYTES_LIMIT ? result : null;
}

function localPdfImageObject(page,objectId){
  return new Promise((resolve,reject)=>{
    try { page.objs.get(objectId,resolve); }
    catch(error) { reject(error); }
  });
}

async function localPdfPageImages(page,pdfjs,pageNumber,state){
  if (state.stopped) return;
  const list=await page.getOperatorList();
  const objectOps=new Set([
    pdfjs.OPS.paintImageXObject,
    pdfjs.OPS.paintJpegXObject,
    pdfjs.OPS.paintImageXObjectRepeat,
  ]);
  for (let i=0;i<list.fnArray.length;i++){
    const op=list.fnArray[i], args=list.argsArray[i];
    if (!objectOps.has(op) && op!==pdfjs.OPS.paintInlineImageXObject) continue;
    if (state.attempts>=LOCAL_PDF_IMAGE_ATTEMPT_LIMIT || state.images.length>=LOCAL_PDF_IMAGE_LIMIT){
      state.truncated=true; state.stopped=true; return;
    }
    state.attempts++;
    try {
      const image=op===pdfjs.OPS.paintInlineImageXObject ? args[0] : await localPdfImageObject(page,args[0]);
      const dataUrl=localPdfImageDataUrl(image,pdfjs);
      if (!dataUrl) { state.skipped++; continue; }
      if (state.seen.has(dataUrl)) { state.skipped++; continue; }
      const size=Math.ceil((dataUrl.length-dataUrl.indexOf(",")-1)*3/4);
      if (state.totalBytes+size>LOCAL_PDF_IMAGE_TOTAL_BYTES_LIMIT){
        state.skipped++; state.truncated=true; state.stopped=true; return;
      }
      state.seen.add(dataUrl);
      state.totalBytes+=size;
      state.images.push({
        filename:`pdf-page-${pageNumber}-image-${state.images.length+1}.jpg`,
        page:pageNumber,
        data_url:dataUrl,
      });
      if (state.images.length>=LOCAL_PDF_IMAGE_LIMIT){
        state.truncated=true; state.stopped=true; return;
      }
    } catch {
      state.skipped++;
    }
  }
}

// Text of every page, pages separated by a blank line (like the backend's pypdf extraction).
async function localPdfText(file){
  const pdfjs=await loadPdfjs();
  const pdf=await pdfjs.getDocument({ data:await file.arrayBuffer() }).promise;
  const pages=[], imageState={images:[],seen:new Set(),skipped:0,attempts:0,totalBytes:0,truncated:false,stopped:false};
  for (let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i), content=await page.getTextContent();
    pages.push(content.items.map(it=>it.str+(it.hasEOL ? "\n" : " ")).join("").trim());
    if (!imageState.stopped){
      try { await localPdfPageImages(page,pdfjs,i,imageState); }
      catch { imageState.skipped++; }
    }
  }
  // join words a line break split with a hyphen ("moni- toring" -> "monitoring")
  const text=pages.filter(Boolean).join("\n\n").replace(/(\p{Ll})-\s+(\p{Ll})/gu,"$1$2");
  return {
    text,
    pages:pdf.numPages,
    images:imageState.images,
    imagesSkipped:imageState.skipped,
    imagesTruncated:imageState.truncated,
  };
}

// A thesis opens with front matter (title page, acknowledgements, table of contents) that says nothing about the research.
// Keep the author's abstract if there is one, and start the body at the last "Introduction" or "Chapter 1" heading of the
// opening pages (the first one is usually the table of contents).
const FRONT_STOP=/\n\s*(?:r[ée]sum[ée]|abstract|key\s*words|mots[- ]cl[ée]s|table of contents|contents|acknowledge?ments|remerciements|list of|dedication|preface)\b/i;
function localAbstractAndBody(text){
  const head=text.slice(0, Math.max(30000, Math.floor(text.length*0.15)));
  let abstract="";
  // the first "Abstract" heading followed by prose (the table of contents lists it with a page number or dot leaders)
  for (const am of head.matchAll(/(?:^|\n)[ \t]*(?:abstract|summary|r[ée]sum[ée])[ \t]*:?[ \t]*\n/gi)){
    const rest=text.slice(am.index+am[0].length, am.index+am[0].length+6000);
    if (/^\s*[ivxlc\d]{1,5}\s*\n/i.test(rest) || /\.{5,}/.test(rest.slice(0,400))) continue;
    const stop=rest.search(FRONT_STOP);
    abstract=(stop>300 ? rest.slice(0,stop) : rest.slice(0,3000)).trim();
    break;
  }
  let start=0, m;
  const intro=/(?:^|\n)[ \t]*(?:(?:CHAPTER|Chapter)[ \t]+(?:1|ONE|One|I)\b|(?:CHAPITRE|Chapitre)[ \t]+(?:1|UN|Un|I)\b|(?:1\.?[ \t]*)?(?:INTRODUCTION|Introduction)\b)/g;
  while ((m=intro.exec(head))) start=m.index;
  return { abstract, body:text.slice(start) };
}
// The most representative sentences of a text, chosen by score (not position) until the budget is used, then put back
// in their original order. Very long "sentences" (name lists, tables run together) are left out.
function localPick(text, budget){
  const { sentences, order }=localRanked(text), keep=[];
  let used=0;
  for (const i of order){
    const s=sentences[i];
    if (s.length>600 || used+s.length+1>budget) continue;
    keep.push(i); used+=s.length+1;
    if (used>budget-80) break;
  }
  return keep.sort((i,j)=>i-j).map(i=>sentences[i]).join(" ");
}

// AI draft on the live site: api/summarize.js (a Vercel function) asks an open-weight model on Groq (gpt-oss-20b). A long PDF is cut
// down first to the author's abstract and the most representative sentences of the body, so one request fits the free tier.
const AI_INPUT_CHARS=16000;
function aiInputFor(text){
  const input=text.replace(/\r\n?/g,"\n").trim();
  if (input.length<=AI_INPUT_CHARS) return input;
  const { abstract, body }=localAbstractAndBody(input);
  const lead=abstract.slice(0, 4000);
  return (lead ? lead+"\n\n" : "") + localPick(body, AI_INPUT_CHARS-lead.length-2);
}
async function liveAiSummary(text){
  const input=aiInputFor(text);
  const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(), 30000);
  try {
    const r=await fetch("/api/summarize", { method:"POST", signal:ctrl.signal, headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ text:input, words:220 }) });
    const out=await r.json().catch(()=>({}));
    if (!r.ok || !out.summary) throw new Error(out.error || `HTTP ${r.status}`);
    return out;
  } finally { clearTimeout(timer); }
}
