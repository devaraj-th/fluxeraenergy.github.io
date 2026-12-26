import {screenProject} from './decision-center.mjs';
export const LOCAL_PROJECTS_KEY='fluxera-sizing-projects-v1';
export const PROJECT_HANDOFF_KEY='fluxera-sizing-handoff-v1';
export const SIZING_KEYS=['mw','hours','soc','efficiency','retention','margin'];
export const STARTER_SCENARIO={mw:'10',hours:'4',soc:'90',efficiency:'95',retention:'80',margin:'5'};
// Only six explicit numeric assumptions are retained; no business identity, price, or contact data.
export function validateSizing(input){
 if(!input||typeof input!=='object')throw Error('No sizing assumptions.');
 const values=Object.fromEntries(SIZING_KEYS.map(k=>{
  const v=input[k];if(typeof v!=='string'||!v.trim()||v.length>32||!Number.isFinite(Number(v)))throw Error('Enter all six valid sizing assumptions.');
  return [k,String(Number(v))];
 }));
 const result=screenProject(Object.fromEntries(SIZING_KEYS.map(k=>[k,Number(values[k])])));
 return {values,result};
}
export function readProjectList(raw){
 let data;try{data=JSON.parse(raw||'[]')}catch{return []}
 if(!Array.isArray(data))return [];
 return data.slice(0,20).flatMap(x=>{
  try{if(typeof x.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(x.id)||typeof x.savedAt!=='string'||!Number.isFinite(Date.parse(x.savedAt)))return [];
   return [{id:x.id,savedAt:x.savedAt,values:validateSizing(x.values).values}];
  }catch{return []}
 });
}
export function tenderDashboard(records,tenderState){
 const verified=records.filter(x=>x.kind==='tenders'&&x.status==='published'&&x.verified&&!x.demo);
 return {total:verified.length,upcoming:verified.filter(x=>['future','today'].includes(tenderState(x.meta?.deadline))).length,elapsed:verified.filter(x=>tenderState(x.meta?.deadline)==='elapsed').length,unknown:verified.filter(x=>!['future','today','elapsed'].includes(tenderState(x.meta?.deadline))).length};
}
export function htmlReport(title,edition,rows,createdAt){
 const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+e(title)+' | Fluxera Energy</title><style>body{font:16px/1.5 system-ui,sans-serif;color:#102b43;max-width:930px;margin:40px auto;padding:0 22px}header{border-bottom:4px solid #0b4fc9;padding-bottom:18px;margin-bottom:24px}h1{font-size:32px;line-height:1.1;margin:12px 0}p{color:#40576c}table{border-collapse:collapse;width:100%;table-layout:fixed}td{padding:9px 12px;border:1px solid #dce5ee;overflow-wrap:anywhere;vertical-align:top}td:first-child{font-weight:650;background:#f2f6fa}tr{break-inside:avoid}footer{margin:24px 0;font-size:14px}@media print{body{margin:0;padding:0;font-size:11pt}header{break-after:avoid}tr{break-inside:avoid}}</style></head><body><header><strong>FLUXERA ENERGY</strong><h1>'+e(title)+'</h1><p>Model edition '+e(edition)+' · Exported UTC '+e(createdAt)+'</p></header><table aria-label="Decision brief"><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table><footer>Generated from user-entered assumptions. Not a verified quotation, approved engineering design, or investment recommendation.<br>Source: https://fluxeraenergy.com/decision-center/ · Open this file in a browser and print or save as PDF.</footer></body></html>';
}
