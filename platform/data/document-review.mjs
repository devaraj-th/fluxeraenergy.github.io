export const DOC_REVIEW_VERSION='2026-12-25.2';
export const MAX_DOCUMENT_CHARS=500000;
const MAX_MATCHES=12;
export const DOCUMENT_TOPICS=[
 {id:'power',label:'AC discharge power',pattern:/\b(?:AC\s+(?:discharge\s+)?power|(?:guaranteed|required|rated)\s+(?:AC\s+)?power|power\s+(?:rating|capacity)|discharge\s+power)\b/i,unit:'MW'},
 {id:'energy',label:'Delivered AC energy',pattern:/\b(?:delivered\s+(?:AC\s+)?energy|(?:guaranteed|required|usable|rated)\s+(?:AC\s+)?energy|energy\s+(?:rating|capacity)|discharge\s+energy)\b/i,unit:'MWh'},
 {id:'duration',label:'Discharge duration',pattern:/\b(?:discharge\s+duration|storage\s+duration|duration\s+of\s+discharge)\b/i,unit:'h'},
 {id:'warranty',label:'Warranty term',pattern:/\b(?:warranty|guarantee)\s+(?:term|period|duration)\b|\b(?:product|performance|system)\s+warranty\b/i,unit:'years'},
 {id:'availability',label:'Availability guarantee',pattern:/\bavailability(?:\s+(?:guarantee|requirement|target))?\b/i,unit:'%'},
 {id:'capex',label:'EPC quoted price',pattern:/\b(?:EPC\s+(?:price|cost|value)|(?:total|quoted)\s+(?:EPC\s+)?(?:price|contract\s+value)|contract\s+price)\b/i,unit:'INR crore'},
 {id:'om',label:'Annual O&M cost',pattern:/\b(?:annual|yearly)\s+(?:O\s*&\s*M|operation(?:s)?\s+and\s+maintenance)\b|\bO\s*&\s*M\s+(?:annual|yearly)\b/i,unit:'INR crore'},
 {id:'grid',label:'Grid, site and connection scope',pattern:/\b(?:grid\s+connection|point\s+of\s+(?:interconnection|connection)|transformer|substation|land\s+scope|evacuation)\b/i},
 {id:'safety',label:'Safety, thermal and fire protection',pattern:/\b(?:fire\s+(?:safety|suppression|protection)|thermal\s+(?:management|runaway)|NFPA\s*855|UL\s*9540A?|IEC\s*62933|emergency\s+shutdown)\b/i},
 {id:'degradation',label:'Degradation, augmentation and acceptance',pattern:/\b(?:degradation|augmentation|capacity\s+retention|acceptance\s+test|performance\s+test|state\s+of\s+health)\b/i},
 {id:'scope',label:'Scope, exclusions and delivery',pattern:/\b(?:scope\s+of\s+(?:work|supply)|exclusions?|excluded|delivery\s+(?:schedule|period)|commissioning|balance\s+of\s+plant|taxes)\b/i},
 {id:'commercial',label:'Commercial terms and risk',pattern:/\b(?:liquidated\s+damages|performance\s+(?:security|bond)|payment\s+terms|bid\s+security|EMD|limitation\s+of\s+liability|force\s+majeure|insurance|termination)\b/i}
];
const units={
 'MW':/\b(\d+(?:\.\d+)?)\s*(MW|kW)\b/gi,
 'MWh':/\b(\d+(?:\.\d+)?)\s*(MWh|kWh)\b/gi,
 'h':/\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|h)\b/gi,
 'years':/\b(\d+(?:\.\d+)?)\s*(years?|yrs?|months?)\b/gi,
 '%':/\b(\d+(?:\.\d+)?)\s*(%|percent)\s*(?=$|[\s,.;)])/gi,
 'INR crore':/(?:₹\s*|\bINR\s*|\bRs\.?\s*)(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr\b|lakhs?|lacs?|million|mn\b|billion|bn\b)?/gi
};
function normalize(value,unit,target){
 let n=Number(value.replaceAll(',',''));if(!Number.isFinite(n)||n<0)return null;
 const u=(unit||'').toLowerCase();
 if(target==='MW'||target==='MWh')n*=u.startsWith('k')?.001:1;
 if(target==='years'&&u.startsWith('month'))n/=12;
 if(target==='INR crore')n*=u.startsWith('cr')?1:u.startsWith('la')?.01:['million','mn'].includes(u)?.1:['billion','bn'].includes(u)?100:1e-7;
 if(target==='%'&&n>100)return null;
 return Math.round(n*1e8)/1e8;
}
function candidates(text,topic){
 if(!topic.unit)return [];
 // Do not interpret ranges, alternatives, non-explicit units, concatenated
 // MW/MWh ratios or negatives as one authoritative value.
 const labelled=topic.pattern.exec(text);if(!labelled)return [];
 const after=text.slice(labelled.index+labelled[0].length);
 // Multiple populated columns, negatives and ambiguous table rows are evidence only.
 if((text.match(/\|/g)||[]).length>1||/(?:^|\s)-\d/.test(after))return [];
 if(/\b(?:not|excluding|except|or|between|up\s+to|indicative|approx(?:imately)?|TBD|subject\s+to)\b|\d\s*[-–—]\s*\d|\d\s*\/\s*\d/i.test(after))return [];
 const found=Array.from(after.matchAll(units[topic.unit]),m=>({value:normalize(m[1],m[2],topic.unit),raw:m[0].trim()})).filter(m=>m.value!==null);
 return found.length===1?found:[];
}
export function inspectDocument(doc){
 if(!doc||typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>180||!Array.isArray(doc.pages)||doc.pages.length<1||doc.pages.length>100)throw Error('Invalid document.');
 let count=0;const matches=Object.fromEntries(DOCUMENT_TOPICS.map(t=>[t.id,[]]));const totals=Object.fromEntries(DOCUMENT_TOPICS.map(t=>[t.id,0]));
 for(const p of doc.pages){
  if(!Number.isInteger(p.page)||p.page<1||typeof p.text!=='string')throw Error('Invalid document text.');
  count+=p.text.length;if(count>MAX_DOCUMENT_CHARS)throw Error('Document text exceeds 500,000 characters.');
  const lines=p.text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
   const raw=lines[i].trim();if(!raw)continue;
   // Limit per-line regex cost and quote length. Never join unlabeled lines as numeric evidence.
   const text=raw.slice(0,2000);
   for(const topic of DOCUMENT_TOPICS){
    if(!topic.pattern.test(text))continue;
    totals[topic.id]++;
    if(matches[topic.id].length<MAX_MATCHES){
     matches[topic.id].push({page:p.page,line:i+1,text:text.slice(0,400),ocr:p.ocr===true,confidence:p.ocr===true&&Number.isFinite(p.confidence)?p.confidence:null,values:p.ocr===true||p.unreadable===true?[]:candidates(text,topic)});
    }
   }
  }
 }
 return {name:doc.name,pageCount:doc.pages.length,charCount:count,ocrPages:doc.pages.filter(p=>p.ocr===true).length,unreadablePages:doc.pages.filter(p=>p.unreadable===true).length,topics:DOCUMENT_TOPICS.map(t=>{
  const snippets=matches[t.id];const values=[...new Set(snippets.flatMap(x=>x.values.map(v=>v.value)))];
  // If any matched line is ambiguous, or not all matched lines were inspected,
  // no value can be treated as a single numerical candidate.
  const single=!doc.pages.some(p=>p.unreadable===true)&&t.unit&&values.length===1&&totals[t.id]===snippets.length&&snippets.every(x=>x.values.length===1)?values[0]:null;
  return {id:t.id,label:t.label,unit:t.unit||'',snippets,total:totals[t.id],candidate:single,conflict:values.length>1};
 })};
}
export function compareDocuments(rfp,bids){
 if(!rfp||!Array.isArray(bids)||bids.length<1||bids.length>4)throw Error('Select an RFP and one to four bids.');
 return DOCUMENT_TOPICS.map(t=>{
  const requirement=rfp.topics.find(x=>x.id===t.id);
  const offers=bids.map(b=>{
   const offer=b.topics.find(x=>x.id===t.id);
   let signal='not-comparable';
   // Only explicit minimum-style numerical topics get a preliminary deviation;
   // price/O&M are proposed costs, not technical compliance.
   if(['power','energy','duration','warranty','availability'].includes(t.id)&&requirement?.candidate!==null&&requirement?.candidate!==undefined&&offer?.candidate!==null&&offer?.candidate!==undefined){
    signal=offer.candidate<requirement.candidate?'possible-gap':'at-or-above';
   }
   return {name:b.name,offer,signal};
  });
  return {id:t.id,label:t.label,requirement,offers};
 });
}
export function reviewConclusion(rows,reviews,bidCount){
 if(!rows.length||bidCount<1)return {reviewed:0,gaps:0,open:0,complete:false};
 let reviewed=0,gaps=0,open=0;
 for(const row of rows)for(let j=0;j<bidCount;j++){
  const choice=reviews[row.id+':'+j];
  // A positive human review needs a traceable passage on BOTH sides.
  // Missing evidence is not equivalent to compliance.
  const hasEvidence=!!row.requirement?.snippets?.length&&!!row.offers?.[j]?.offer?.snippets?.length;
  if(choice==='gap')gaps++;
  else if(choice==='reviewed'&&hasEvidence)reviewed++;
  else open++;
 }
 return {reviewed,gaps,open,complete:open===0&&gaps===0};
}
export const safeCsvCell=value=>{
 const s=String(value??'');
 return '"'+(/^[\s\uFEFF]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';
};
