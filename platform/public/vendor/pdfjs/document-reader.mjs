// Browser-only reading; no file or OCR result is sent to a server.
import {getDocument,GlobalWorkerOptions} from './pdf.min.mjs';
GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.min.mjs';
const MAX_PAGES=100,MAX_CHARS=500000,MAX_OCR=5;
let loading;
function ocrLibrary(){
 if(window.Tesseract)return Promise.resolve(window.Tesseract);
 if(!loading)loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='/vendor/ocr/tesseract.min.js';
  script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(Error('OCR unavailable.'));
  script.onerror=()=>reject(Error('Could not load local OCR.'));document.head.appendChild(script);
 }).catch(e=>{loading=null;throw e});return loading;
}
function limit(promise,ms,msg){let timer;return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error(msg)),ms))]).finally(()=>clearTimeout(timer))}
function rows(items){
 const sorted=items.filter(x=>typeof x.str==='string'&&x.str.trim()&&Array.isArray(x.transform)).map(x=>({str:x.str.trim(),x:x.transform[4],y:x.transform[5],width:x.width||0})).sort((a,b)=>b.y-a.y||a.x-b.x);
 const lines=[];let row;
 for(const item of sorted){if(!row||Math.abs(item.y-row.y)>3){row={y:item.y,cells:[]};lines.push(row)}row.cells.push(item)}
 return lines.map(row=>{let s='',end=0;for(const c of row.cells.sort((a,b)=>a.x-b.x)){s+=(s?(c.x-end>20?' | ':' '):'')+c.str;end=c.x+c.width}return s}).join('\n')
}
window.FluxeraPdfText=async(file,{ocr=false}={})=>{
 if(!file||file.size>12*1024*1024)throw Error('PDF maximum is 12 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('This file is not a PDF.');
 const task=getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,useWasm:false,useWorkerFetch:false,stopAtErrors:true,enableXfa:false});
 let worker,initialized;try{
  const pdf=await limit(task.promise,20000,'PDF open timed out. Try a smaller file.');
  if(pdf.numPages>MAX_PAGES)throw Error('PDF exceeds 100 pages; split it.');
  let chars=0,scanned=0;const pages=[];
  for(let p=1;p<=pdf.numPages;p++){
   const [page,content]=await limit((async()=>{const page=await pdf.getPage(p);return [page,await page.getTextContent()]})(),15000,'PDF reading timed out.');
   let text=rows(content.items),confidence=null,usedOcr=false,unreadable=false;
   if(text.trim().length<20){scanned++;
    if(ocr&&scanned<=MAX_OCR){
     if(!worker){const lib=await limit(ocrLibrary(),15000,'OCR library load timed out.');initialized=lib.createWorker('eng',1,{workerPath:'/vendor/ocr/worker.min.js',corePath:'/vendor/ocr/tesseract-core-lstm.js',langPath:location.origin+'/vendor/ocr',workerBlobURL:false,cacheMethod:'none',gzip:true});worker=await limit(initialized,60000,'OCR initialization timed out.')}
     const base=page.getViewport({scale:1}),scale=Math.min(2.5,1800/base.width,2200/base.height);
     const viewport=page.getViewport({scale}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     const render=page.render({canvas,canvasContext:canvas.getContext('2d'),viewport});
     try{await limit(render.promise,15000,'Scanned page rendering timed out.');const result=await limit(worker.recognize(canvas),45000,'Page OCR timed out.');text=result.data.text||'';confidence=Math.round(result.data.confidence||0);usedOcr=true;}finally{render.cancel();canvas.width=canvas.height=0}
    }else unreadable=true;
   }
   chars+=text.length;if(chars>MAX_CHARS)throw Error('Text exceeds 500,000 characters; split the document.');
   pages.push({page:p,text,ocr:usedOcr,confidence,unreadable});page.cleanup();
  }
  if(!pages.some(p=>p.text.trim().length>=20))throw Error('No usable embedded text. Enable local English OCR and retry, or paste extracted text.');
  return pages;
 }finally{if(worker)await worker.terminate();else if(initialized)initialized.then(w=>w.terminate()).catch(()=>{});await task.destroy()}
};
