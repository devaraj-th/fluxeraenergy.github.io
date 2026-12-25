// Date-only deadlines are interpreted in IST for India-focused tenders.
// A known HH:MM IST cutoff is honored; unspecified time remains ambiguous today.
/** @param {Record<string,string>} meta @param {number} [now] @returns {'open'|'today'|'closed'|'unknown'} */
export function tenderStatus(meta, now=Date.now()) {
  const date=meta?.deadline;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return 'unknown';
  const midnight=Date.parse(date+'T00:00:00+05:30');
  if(!Number.isFinite(midnight)||new Date(midnight+19800000).toISOString().slice(0,10)!==date)return 'unknown';
  const time=meta.submission_time?.match(/^([01]\d|2[0-3]):([0-5]\d)\s*IST(?:\b|$)/i);
  if(time&&now>=midnight+(Number(time[1])*60+Number(time[2]))*60000)return 'closed';
  if(now>=midnight+86400000)return 'closed';
  if(now>=midnight)return 'today';
  return 'open';
}
/** @param {Record<string,string>} meta @param {number} [now] */
export function currentTender(meta, now=Date.now()){return ['open','today'].includes(tenderStatus(meta,now));}
/** @param {string} section */
export function commercialOffer(section){
 const offers={
  tenders:{heading:'Need help assessing a tender?',description:'Tell us which opportunity you are evaluating. Request a tailored technical, commercial or bid-readiness discussion.',action:'Request tender analysis',interest:'Tender opportunities',challenge:'I would like help assessing a tender.\nMy requirements:'},
  research:{heading:'Make better procurement decisions',description:'Request a tailored research or BESS bid-comparison discussion. Tell us your decision, scope and timeline.',action:'Request a research consultation',interest:'Pre-bid & bid evaluation',challenge:'I am interested in a tailored research or bid evaluation discussion.\nMy decision or requirement:'},
  news:{heading:'Get relevant energy intelligence',description:'Tell us which companies, markets and technology developments matter to your business.',action:'Share intelligence needs',interest:'Market news & research',challenge:'I would like relevant industry intelligence.\nMy interests:'},
  marketplace:{heading:'Looking for battery or BESS equipment?',description:'Share specifications, quantity, location and timing. We will review your interest; supplier availability is not guaranteed.',action:'Request procurement support',interest:'Find suppliers / procurement',challenge:'Equipment or service needed:\nQuantity / capacity:\nLocation and timeline:'},
  recycling:{heading:'Need battery recycling or recovery services?',description:'Tell us your battery type, approximate quantity, region and service requirement. Fluxera facilitates discovery and does not handle battery waste.',action:'Request recycling assistance',interest:'Battery recycling',challenge:'Battery chemistry / type:\nApproximate quantity:\nLocation and required service:'},
  companies:{heading:'Build your energy business network',description:'Tell us about your company and services to register interest in a reviewed business listing.',action:'Register company interest',interest:'List my company / products',challenge:'Business category and services:\nOfficial website:\nLocation:'}
 };
 return offers[section]??null;
}
/** @param {{source:string,consent:number|boolean}[]} surveys @param {{status:string}[]} enquiries */
export function leadSummary(surveys,enquiries){
 const counts=new Map();
 for(const row of surveys){
  const key=row.source||'unknown';const a=counts.get(key)||{source:key,responses:0,contactOptIns:0};
  a.responses++;if(row.consent)a.contactOptIns++;counts.set(key,a);
 }
 return {responses:surveys.length,contactOptIns:surveys.filter(r=>!!r.consent).length,enquiries:enquiries.length,
   openEnquiries:enquiries.filter(r=>['new','in_review'].includes(r.status)).length,
   bySource:[...counts.values()].sort((a,b)=>b.contactOptIns-a.contactOptIns||b.responses-a.responses||a.source.localeCompare(b.source))};
}
