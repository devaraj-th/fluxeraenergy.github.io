// User-entered planning inputs only. No customs classification, tax or duty determination.
export function procurementCost({quantity,unitPrice,freight,insurance,chargeRate,local,other}){
 const values=[quantity,unitPrice,freight,insurance,chargeRate,local,other];
 if(!values.every(Number.isFinite)||quantity<=0||quantity>1e9||unitPrice<0||unitPrice>1e9||[freight,insurance,local,other].some(n=>n<0||n>1e12)||chargeRate<0||chargeRate>100)return null;
 const goods=quantity*unitPrice,base=goods+freight+insurance,charge=base*chargeRate/100,total=base+charge+local+other;
 if(!Number.isFinite(total)||total>1e15)return null;
 return {goods,base,charge,total,unitCost:total/quantity};
}
export function organicSummary(rows,today,days=7){
 const end=Date.parse(today+'T00:00:00Z');
 if(!Number.isFinite(end)||!Number.isInteger(days)||days<1||days>30)return {total:0,series:[],channels:[]};
 const series=Array.from({length:days},(_,i)=>({day:new Date(end-(days-1-i)*86400000).toISOString().slice(0,10),requests:0}));
 const entries=new Map(series.map(x=>[x.day,x])),sources=new Map();
 for(const r of rows){const day=entries.get(r.day);if(!day||!Number.isSafeInteger(r.requests)||r.requests<0)continue;day.requests+=r.requests;sources.set(r.source,(sources.get(r.source)||0)+r.requests)}
 return {total:series.reduce((s,x)=>s+x.requests,0),series,channels:[...sources.entries()].map(([source,requests])=>({source,requests})).sort((a,b)=>b.requests-a.requests||a.source.localeCompare(b.source))};
}
