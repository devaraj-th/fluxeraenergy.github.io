import {sizeBess} from './bess-sizing.mjs';
import {finance,CRORE} from './engineering-tools.mjs';
export const DECISION_EDITION='2026-12-26.1';
export const projectEvidence=[
 ['delivery','AC delivery point and required dispatch profile documented'],
 ['site','Site, grid interface and operating environment identified'],
 ['quote','Supplier scope, warranty and performance evidence available'],
 ['budget','Commercial scope, budget and delivery timeline documented'],
];
const required=(x,label,min,max,integer=false)=>{if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max||(integer&&!Number.isInteger(x)))throw Error(label+' must be '+(integer?'a whole number ':'')+'between '+min+' and '+max+'.');return x};
const optional=(x,label,min,max)=>x==null?null:required(x,label,min,max);
const status=x=>{if(!['yes','no','unknown'].includes(x))throw Error('Invalid evidence status.');return x};
export function screenProject(x){
 const costFields=[['batteryPerKwh','Battery unit rate',0,1e6],['pcsPerKw','PCS unit rate',0,1e6],['bopLakh','Balance of plant (₹ lakh)',0,1e7]];
 const costs=costFields.map(([k,label,min,max])=>optional(x[k],label,min,max));
 const priced=costs.every(v=>v!==null);
 const physical=sizeBess({mw:x.mw,hours:x.hours,soc:x.soc,efficiency:x.efficiency,retention:x.retention,margin:x.margin,batteryPerKwh:costs[0]??0,pcsPerKw:costs[1]??0,bopLakh:costs[2]??0});
 const evidence=projectEvidence.map(([key,label])=>({key,label,state:status(x.evidence?.[key]??'unknown')}));
 const gaps=evidence.filter(x=>x.state!=='yes');
 const prices=priced?{battery:physical.battery,pcs:physical.pcs,bop:physical.bop,total:physical.total,perDeliveredKwh:physical.perDeliveredKwh}:null;
 return {acMwh:physical.acMwh,dcMwh:physical.dcMwh,mw:x.mw,prices,evidence,gaps,gapCount:gaps.length};
}
export function screenEconomics(project,x){
 if(!project||!Number.isFinite(project.mw)||!Number.isFinite(project.acMwh))throw Error('Complete a valid sizing screen first.');
 const inputs={...x,mw:project.mw,duration:project.acMwh/project.mw};const base=finance(inputs);
 const below=finance({...inputs,sell:inputs.sell*.8}),above=finance({...inputs,buy:Math.min(1000,inputs.buy*1.2)});
 const zero=finance({...inputs,sell:0}),one=finance({...inputs,sell:1}),slope=one.npv-zero.npv;
 const breakEven=slope>1e-6?Math.max(0,-zero.npv/slope):null;
 return {base,lowerDischargeNpv:below.npv,higherChargeNpv:above.npv,higherChargeTariff:Math.min(1000,inputs.buy*1.2),breakEvenTariff:breakEven,fullCapex:inputs.capex*CRORE};
}
const quoteCosts=[['unitPrice','Unit price'],['freight','Freight & delivery'],['duties','Duty and non-recoverable tax'],['extra','Other cost / scope additions'],['discount','Total discount']];
export function screenQuotes(x){
 const quantity=required(x.quantity,'Common quantity',.001,1e6),minWarranty=x.minWarranty==null?null:required(x.minWarranty,'Minimum warranty months',0,600,true);
 if(typeof x.unit!=='string'||!x.unit.trim()||x.unit.length>40)throw Error('Enter the common pricing unit.');
 if(typeof x.requirement!=='string'||x.requirement.trim().length<3||x.requirement.length>200)throw Error('Describe one common product requirement.');
 if(!Array.isArray(x.quotes)||x.quotes.length<2||x.quotes.length>3)throw Error('Compare two or three quotations.');
 const rows=x.quotes.map((q,i)=>{
  const checks=[['Same technical specification',status(q.spec)],['Same delivery scope and tax basis',status(q.scope)],['Current written supplier quotation reviewed',status(q.current)]];
  const warranty=q.warranty==null?null:required(q.warranty,'Warranty months',0,600,true);if(minWarranty!==null)checks.push(['Minimum warranty',warranty===null?'unknown':warranty>=minWarranty?'yes':'no']);else checks.push(['Warranty documented',warranty===null?'unknown':'yes']);
  const costs=quoteCosts.map(([key,label])=>optional(q[key],label,0,1e10));let total=null;
  if(costs.every(n=>n!==null)){const paise=v=>Math.round(v*100);const gross=paise(quantity*costs[0])+paise(costs[1])+paise(costs[2])+paise(costs[3]),discount=paise(costs[4]);if(!Number.isSafeInteger(gross)||gross>1e14)throw Error('Quote '+(i+1)+' total exceeds supported ₹1 trillion screen range.');if(discount>gross)throw Error('Quote '+(i+1)+' discount exceeds total cost.');total=(gross-discount)/100;}
  const qualifying=total!==null&&checks.every(([,s])=>s==='yes');return {index:i,name:String(q.name||'Quote '+(i+1)).slice(0,80),total,perUnit:total===null?null:total/quantity,warranty,checks,qualifying,missingCost:total===null};
 });
 const comparable=rows.filter(r=>r.qualifying).sort((a,b)=>a.total-b.total);const lowest=comparable.length>=2?comparable[0].total:null;
 const lowRows=lowest===null?[]:comparable.filter(r=>Math.abs(r.total-lowest)<.005);
 const spread=comparable.length>=2?comparable[comparable.length-1].total-comparable[0].total:null;
 return {quantity,unit:x.unit.trim(),requirement:x.requirement.trim(),minWarranty,rows,comparableCount:comparable.length,lowest,lowRows,spread};
}
export function decisionCSV(rows){return '\uFEFF'+rows.map(r=>r.map(v=>{let s=String(v??'');if(typeof v!=='number'&&(/^[\s\u0000-\u001f]*[=+@-]/u.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');}
