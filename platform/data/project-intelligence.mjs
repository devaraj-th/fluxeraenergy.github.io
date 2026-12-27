import {sizeBess} from './bess-sizing.mjs';
import {finance} from './engineering-tools.mjs';
import {screenQuotes} from './decision-center.mjs';
import {methodRows} from './engineering-assurance.mjs';
import {PROJECT_EDITION,PROJECT_SIZING_FIELDS,PROJECT_FINANCE_FIELDS,PROJECT_QUOTE_FIELDS,PROJECT_EVIDENCE} from './project-schema.mjs';
const num=v=>typeof v==='string'&&v.trim()!==''?Number(v):null;
const nums=v=>Object.fromEntries(Object.entries(v).map(([k,s])=>[k,num(s)]));
export function calculateProject(draft){
 let sizing=null,sizingError='',economics=null,financeError='',comparison=null,comparisonError='';
 try{
  const x=nums(draft.sizing);
  if(['mw','hours','soc','efficiency','retention','margin'].some(k=>x[k]===null))throw Error('Enter the six core engineering assumptions.');
  const priced=['batteryPerKwh','pcsPerKw','bopLakh'].every(k=>x[k]!==null);
  const result=sizeBess({...x,batteryPerKwh:x.batteryPerKwh??0,pcsPerKw:x.pcsPerKw??0,bopLakh:x.bopLakh??0});
  sizing={...result,priced};
 }catch(e){sizingError=e.message}
 try{
  if(!sizing)throw Error('Complete the sizing assumptions first.');
  const x=nums(draft.finance);
  if(PROJECT_FINANCE_FIELDS.some(([k])=>x[k]===null))throw Error('Enter all financial and dispatch assumptions.');
  economics=finance({...x,mw:Number(draft.sizing.mw),duration:Number(draft.sizing.hours)});
 }catch(e){financeError=e.message}
 try{
  if(!sizing)throw Error('Complete sizing first so the two proposals refer to one common project.');
  if(draft.quotes.some(q=>!q.name.trim()||!q.source.trim()))throw Error('Enter both actual suppliers and quotation references.');
  comparison=screenQuotes({quantity:1,unit:'project',requirement:draft.sizing.mw+' MW × '+draft.sizing.hours+' h AC delivery',minWarranty:num(draft.minWarranty),quotes:draft.quotes.map(q=>({...q,...Object.fromEntries(PROJECT_QUOTE_FIELDS.map(([k])=>[k,num(q[k])]))}))});
 }catch(e){comparisonError=e.message}
 const gaps=PROJECT_EVIDENCE.filter(([key])=>draft.evidence[key]?.state!=='yes'||!draft.evidence[key]?.reference);
 return {sizing,sizingError,economics,financeError,comparison,comparisonError,gaps};
}
export function projectRows(project){
 const d=project.data,r=calculateProject(d);
 const rows=[['Project',d.title],['Project reference',project.id],['Saved revision',project.revision],['Method edition',PROJECT_EDITION],['Application',d.application],['Location',d.location],['Description',d.description],['Scope','Customer-entered screening, not approved engineering design, compliance certification, investment advice or purchase authority.'],['Sizing inputs'],...PROJECT_SIZING_FIELDS.map(([k,l])=>[l,d.sizing[k]||'Not entered'])];
 if(r.sizing){const s=r.sizing;rows.push(['Net AC MWh',s.acMwh],['Required DC MWh',s.dcMwh],['Required PCS MW',s.pcsNameplateMw],['Selected DC MWh',s.selectedDC],['Selected PCS MW',s.selectedPCS],['Indicative entered equipment subtotal INR',s.priced?s.total:'Not priced'])}else rows.push(['Sizing gap',r.sizingError]);
 rows.push([],['Financial assumptions'],...PROJECT_FINANCE_FIELDS.map(([k,l])=>[l,d.finance[k]||'Not entered']));
 if(r.economics){const f=r.economics;rows.push(['NPV INR',f.npv],['IRR %',f.irr],['LCOS INR/kWh',f.lcos],['Payback years',f.payback],['Daily charge+discharge hours',f.cycleHours],['Year','Energy MWh','Revenue INR','Charge INR','O&M INR','Augmentation INR','Net cash INR'],...f.rows.map(a=>[a.year,a.energyMwh,a.revenue,a.charge,a.operations,a.replacement,a.cash]))}else rows.push(['Finance gap',r.financeError]);
 rows.push([],['Tender reference',d.tender.reference],['Source',d.tender.source],['Tender note',d.tender.note],['Selected Fluxera record ID',d.tender.recordId],['Quote scope','One complete project; entered currency INR'],['Minimum warranty months',d.minWarranty||'Not entered']);
 for(const [i,q] of d.quotes.entries())rows.push(['Quote '+(i+1),q.name,q.source],...PROJECT_QUOTE_FIELDS.map(([k,l])=>[l,q[k]||'Not entered']),['Declared gates',q.spec,q.scope,q.current]);
 if(r.comparison)for(const q of r.comparison.rows) rows.push(['Comparison',q.name,q.total,q.qualifying?'Comparable on declared checks':'Not comparable']);else rows.push(['Comparison gap',r.comparisonError]);
 rows.push([],['Evidence register','Declared status','Reference'],...PROJECT_EVIDENCE.map(([k,l])=>[l,d.evidence[k]?.state||'unknown',d.evidence[k]?.reference||'']),['Customer decision',project.decision],['Decision rationale',project.decision_note],['Decision date',project.decided_at],[],...methodRows('bess-calculator'),...methodRows('bess-financial-calculator'),...methodRows('decision-center'));
 return rows;
}
