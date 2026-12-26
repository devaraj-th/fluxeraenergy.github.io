export const MODULE_KEYS=['tenders','news','research','marketplace','recycling','companies'];
export function indiaDay(now=new Date()){
 return new Date(new Date(now).getTime()+330*60000).toISOString().slice(0,10);
}
export function validDay(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s;
}
export function tenderState(deadline,now=new Date()){
 if(!validDay(deadline))return 'unknown';
 const today=indiaDay(now);
 return deadline<today?'elapsed':deadline===today?'today':'future';
}
export function contentQuality(records,now=new Date()){
 const editorial=['tenders','news','research'],today=indiaDay(now);
 const rows=records.filter(r=>!r.demo);
 const issues=[];
 const modules=MODULE_KEYS.map(kind=>{
  const all=rows.filter(r=>r.kind===kind),published=all.filter(r=>r.status==='published'),verified=published.filter(r=>r.verified),review=all.filter(r=>['pending','draft'].includes(r.status));
  for(const r of published){
   const reasons=[];
   if(!r.verified)reasons.push('Business or editorial verification incomplete');
   if(editorial.includes(kind)&&!/^https:\/\//i.test(r.meta?.source||''))reasons.push('Missing original HTTPS source');
   if(kind==='tenders'){
    if(!r.meta?.reference)reasons.push('Source reference missing');
    const state=tenderState(r.meta?.deadline,now);
    if(state==='unknown')reasons.push('Deadline missing / ambiguous');
    if(state==='elapsed')reasons.push('Published deadline elapsed — archive or recheck');
    if(state==='today')reasons.push('Closing date today — confirm issuer time');
    const checked=r.meta?.verified_on;if(!validDay(checked)||Date.parse(today)-Date.parse(checked)>7*86400000||checked>today)reasons.push('Check current source and amendment date');
   }
   if(kind==='marketplace'&&!r.meta?.specs&&!r.meta?.capacity&&!r.meta?.power)reasons.push('Product specifications incomplete');
   if(kind==='marketplace'&&!r.meta?.image_url)reasons.push('Actual supplier product image not approved');
   if(kind==='recycling'&&!r.meta?.licence)reasons.push('Document authorization status before claiming verified recycling service');
   if(kind==='companies'&&!r.meta?.website)reasons.push('Official business website / evidence not supplied');
   if(reasons.length)issues.push({id:r.id,title:r.title,kind,reasons});
  }
  return {kind,published:published.length,verified:verified.length,review:review.length};
 });
 return {modules,issues,reviewedOn:today};
}
