'use client';
import {useState,useRef} from 'react';
import Link from 'next/link';
import {FileSearch,Download} from 'lucide-react';
import {methodRows} from '../data/engineering-assurance.mjs';
import {inspectDocument,compareDocuments,reviewConclusion,safeCsvCell,DOC_REVIEW_VERSION} from '../data/document-review.mjs';

type Pages={page:number;text:string;ocr?:boolean;confidence?:number|null;unreadable?:boolean}[];
type Result=ReturnType<typeof inspectDocument>;
type Topic=Result['topics'][number];
type Slot={name:string;result:Result|null;error:string;busy:boolean};
type Reader=(file:File,options?:{ocr:boolean})=>Promise<Pages>;
declare global {interface Window{FluxeraPdfText?:Reader}}
let readerPromise:Promise<Reader>|null=null;
function getPdfReader():Promise<Reader>{
 if(window.FluxeraPdfText)return Promise.resolve(window.FluxeraPdfText);
 if(readerPromise)return readerPromise;
 readerPromise=new Promise<Reader>((resolve,reject)=>{
  const script=document.createElement('script');script.type='module';script.src='/vendor/pdfjs/document-reader.mjs';
  script.onload=()=>window.FluxeraPdfText?resolve(window.FluxeraPdfText):reject(Error('PDF reader could not start.'));
  script.onerror=()=>reject(Error('PDF reader unavailable. Paste extracted text instead.'));
  document.head.appendChild(script);
 }).catch(error=>{readerPromise=null;throw error});
 return readerPromise;
}
const empty=():Slot=>({name:'',result:null,error:'',busy:false});
const summary=(t:Topic|undefined)=>!t||!t.total?'No matching passage':t.conflict?'Conflicting numerical candidates':t.candidate!==null?t.candidate+' '+t.unit:t.total+' candidate passage'+(t.total===1?'':'s')+'; review needed';
function Evidence({topic}:{topic?:Topic}){
 if(!topic?.total)return <span className="muted">No matching passage</span>;
 return <details className="document-evidence"><summary>{summary(topic)}</summary>{topic.snippets.map((s,i)=><blockquote key={i}><small>Page {s.page}, extracted line {s.line}{s.ocr?' · OCR candidate ('+s.confidence+'% confidence; verify original)':''}</small><p>{s.text}</p></blockquote>)}{topic.total>topic.snippets.length&&<p className="muted">Showing {topic.snippets.length} of {topic.total} matches. Review the complete original document.</p>}</details>
}
export default function DocumentReview({mode}:{mode:'prebid'|'bids'}){
 const [ocr,setOcr]=useState(false);
 const [slots,setSlots]=useState<Slot[]>(()=>Array.from({length:mode==='bids'?3:1},empty));
 const [reviews,setReviews]=useState<Record<string,string>>({});const [notes,setNotes]=useState<Record<string,string>>({});
 const [pastes,setPastes]=useState<Record<number,string>>({});const epochs=useRef<Record<number,number>>({});
 const put=(i:number,s:Slot)=>setSlots(xs=>xs.map((x,j)=>j===i?s:x));
 const resetReview=()=>{setReviews({});setNotes({})};
 function remove(i:number){epochs.current[i]=(epochs.current[i]||0)+1;put(i,empty());setPastes(p=>({...p,[i]:''}));resetReview()}
 async function read(i:number,file:File){
  const epoch=(epochs.current[i]||0)+1;epochs.current[i]=epoch;resetReview();put(i,{name:file.name,result:null,error:'',busy:true});
  try{
   if(file.size>12*1024*1024)throw Error('Maximum file size is 12 MB.');
   let pages:Pages;
   if(/\.pdf$/i.test(file.name))pages=await (await getPdfReader())(file,{ocr});
   else if(/\.(txt|md|csv)$/i.test(file.name)){if(file.size>500000)throw Error('Text file exceeds 500 KB. Split the relevant sections.');pages=[{page:1,text:await file.text()}]}
   else throw Error('Use a PDF, TXT, Markdown or CSV.');
   if(!pages.some(p=>p.text.trim()))throw Error('The document has no usable text.');
   const result=inspectDocument({name:file.name.slice(0,180),pages});
   if(epochs.current[i]===epoch)put(i,{name:result.name,result,error:'',busy:false});
  }catch(error){if(epochs.current[i]===epoch)put(i,{name:file.name,result:null,error:(error as Error).message,busy:false})}
 }
 function paste(i:number){
  const text=pastes[i]||'';if(!text.trim())return;
  epochs.current[i]=(epochs.current[i]||0)+1;resetReview();
  try{const result=inspectDocument({name:i===0?'Pasted RFP':'Pasted bid '+i,pages:[{page:1,text}]});put(i,{name:result.name,result,error:'',busy:false})}
  catch(error){put(i,{name:'Pasted text',result:null,error:(error as Error).message,busy:false})}
 }
 const rfp=slots[0].result,offers=slots.slice(1).flatMap(s=>s.result?[s.result]:[]);
 const rows=rfp&&offers.length?compareDocuments(rfp,offers):[];
 const c=reviewConclusion(rows,reviews,offers.length);
 function download(){
  if(!rfp)return;
  const out:(string|number)[][]=[['Fluxera document review',DOC_REVIEW_VERSION],['Scope','Candidate extraction and human review only; not approval or certification.'],['RFP',rfp.name],...methodRows(mode==='prebid'?'prebid-review':'bid-evaluation'),['Topic','Document','Page','Line','Source excerpt','Numerical candidate','Unit','Review','Reviewer note']];
  const add=(d:Result,reviewIndex?:number)=>{for(const t of d.topics){const key=t.id+':'+reviewIndex;const fields=[reviewIndex===undefined?'':reviews[key]||'unreviewed',reviewIndex===undefined?'':notes[key]||''];if(!t.snippets.length)out.push([t.label,d.name,'','','No matching passage','',t.unit,...fields]);else for(const s of t.snippets)out.push([t.label,d.name,s.page,s.line,(s.ocr?'[OCR — verify original] ':'')+s.text,t.candidate??'',t.unit,...fields]);}};
  add(rfp);offers.forEach((o,i)=>add(o,i));
  const url=URL.createObjectURL(new Blob(['\uFEFF'+out.map(r=>r.map(safeCsvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='fluxera-document-evidence.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),250);
 }
 return <section className="commercial-card stack document-review" aria-labelledby="document-review-heading">
  <h2 id="document-review-heading"><FileSearch size={22}/> {mode==='prebid'?'Extract RFP requirements':'Compare RFP and supplier bid documents'}</h2>
  <p>Upload PDFs or text documents. Fluxera finds candidate requirements and offers, cites page or line evidence, and flags possible numerical deviations for human review.</p>
  <p className="muted">Files and review notes remain in this browser session; nothing is uploaded, persisted or sent to an AI service. 12 MB / 100 PDF pages per document, 500 KB text. Optional browser-local English OCR: up to 5 scanned pages per file. OCR numbers require manual verification; multi-column and merged tables may be incomplete. Do not treat extracted snippets or keyword matches as completed compliance.</p>
  <label className="field"><span><input type="checkbox" checked={ocr} onChange={e=>setOcr(e.target.checked)}/> Read scanned PDF pages with local English OCR (slower)</span></label>
  <div className="document-slots">{slots.map((s,i)=><article key={i} className="commercial-card stack"><h3>{i===0?'RFP / requirements':'Supplier bid '+i}</h3><label className="field"><span>Choose {i===0?'RFP':'bid '+i} file</span><input type="file" accept=".pdf,.txt,.md,.csv" disabled={s.busy} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void read(i,file)}}/></label><details><summary>Or paste extracted text</summary><label className="field"><span>{i===0?'RFP':'Bid '+i} text</span><textarea rows={4} maxLength={500000} value={pastes[i]||''} onChange={e=>setPastes(p=>({...p,[i]:e.target.value}))}/></label><button className="btn outline" disabled={s.busy||!pastes[i]?.trim()} onClick={()=>paste(i)}>Analyze text</button></details>{s.busy&&<p role="status">Reading document locally…</p>}{s.error&&<p role="alert" className="form-error">{s.error}</p>}{s.result&&<p role="status"><strong>{s.name}</strong> · {s.result.pageCount} page(s) · {s.result.ocrPages} OCR page(s) · {s.result.unreadablePages} unreadable page(s) · {s.result.topics.filter(t=>t.total).length} of {s.result.topics.length} topics found</p>}{(s.name||pastes[i])&&<button className="btn outline" onClick={()=>remove(i)}>Clear document</button>}</article>)}</div>
  {mode==='bids'&&slots.length<5&&<button className="btn outline" onClick={()=>setSlots(s=>[...s,empty()])}>Add supplier bid</button>}
  {rfp&&mode==='prebid'&&<><h3>Candidate requirements and source text</h3><div className="table-wrap"><table><thead><tr><th>Requirement area</th><th>Evidence found</th></tr></thead><tbody>{rfp.topics.map(t=><tr key={t.id}><td>{t.label}</td><td><Evidence topic={t}/></td></tr>)}</tbody></table></div><p className="muted">Use these passages to review the structured checklist below. A missing result is a review item, not proof that the RFP omits it.</p></>}
  {rfp&&mode==='bids'&&(rows.length?<><h3>Requirement / bid evidence matrix</h3><p role="status">Reviewed with evidence: {c.reviewed} · gaps: {c.gaps} · unresolved: {c.open}. {c.complete?'Human screening recorded for these topics only; no award or compliance decision.':'Resolve evidence and deviations before using price rankings.'}</p><div className="table-wrap"><table><thead><tr><th>Area</th><th>RFP evidence</th>{offers.map((o,i)=><th key={i}>{o.name}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.label}</td><td><Evidence topic={r.requirement}/></td>{r.offers.map((o,i)=>{const key=r.id+':'+i;return <td key={i}><Evidence topic={o.offer}/>{o.signal!=='not-comparable'&&<p className="muted">{o.signal==='possible-gap'?'Possible below-threshold deviation':'Candidate at or above RFP amount; confirm units, scope and contractual wording'}</p>}<label className="field"><span>Review · {r.label} · bid {i+1}</span><select value={reviews[key]||'unreviewed'} onChange={e=>setReviews(v=>({...v,[key]:e.target.value}))}><option value="unreviewed">Unreviewed</option><option value="gap">Gap / clarification required</option><option value="reviewed" disabled={!r.requirement?.total||!o.offer?.total}>Human reviewed source passages</option></select></label><label className="field"><span>Reviewer note</span><input value={notes[key]||''} maxLength={400} onChange={e=>setNotes(v=>({...v,[key]:e.target.value}))}/></label></td>})}</tr>)}</tbody></table></div></>:<p className="muted">Add at least one bid to compare with this RFP.</p>)}
  {rfp&&<button className="btn outline" onClick={download}><Download size={16}/> Export source evidence CSV</button>}
  <p className="muted">For confidential bid documents and complex technical or contractual clauses, keep the original documents under your control and request a separately scoped qualified review.</p>
  <Link href="/workspace/?service=prebid_bid_evaluation" className="text-link">Request professional review</Link>
 </section>
}
