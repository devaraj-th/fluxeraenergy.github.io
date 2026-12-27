// Customer-entered screening assumptions. Shared client/server schema; only recognized fields are persisted.
export const PROJECT_EDITION='2026-12-26.1';
export const PROJECT_APPLICATIONS=['Grid-scale BESS','Commercial / industrial BESS','Renewable integration','Residential / backup','Other battery procurement'];
export const PROJECT_EVIDENCE=[
 ['delivery','AC delivery point, load profile and dispatch requirement'],
 ['site','Site, grid and environmental conditions'],
 ['oem','OEM specifications, warranty and performance curves'],
 ['standards','Applicable standards, safety and acceptance evidence'],
 ['finance','CAPEX, tariff and commercial assumptions'],
 ['tender','Current issuer documents or customer requirements'],
 ['supplier','Supplier scope and written quotation evidence']
];
export const PROJECT_SIZING_FIELDS=[
 ['mw','Net AC discharge power (MW)',.001,10000],['hours','Discharge duration (h)',.1,24],
 ['soc','Usable SOC window (%)',10,100],['efficiency','Discharge-path efficiency (%)',50,100],['retention','End-of-life capacity retention (%)',50,100],['margin','Capacity contingency (%)',0,100],
 ['auxMw','Separately metered discharge auxiliaries (MW)',0,10000],['siteRetention','Site retention (%)',10,100],['pcsDerate','PCS site power derating (%)',10,100],['downstreamEfficiency','PCS-to-delivery efficiency (%)',50,100],
 ['blockMwh','OEM DC block rating (MWh, optional)',.001,1e6],['pcsUnitMw','OEM PCS unit rating (MW, optional)',.001,1e6],
 ['batteryPerKwh','Quoted battery equipment rate (₹/kWh)',0,1e6],['pcsPerKw','Quoted PCS equipment rate (₹/kW)',0,1e6],['bopLakh','Other project allowance (₹ lakh)',0,1e7]
];
export const PROJECT_FINANCE_FIELDS=[
 ['chargeMw','AC charging power (MW)',.001,10000],['capex','Full project CAPEX (₹ crore)',.000001,1e7],['years','Horizon (years)',1,40,true],['cycles','Cycles/day',0,5],['availability','Availability (%)',1,100],['efficiency','Round-trip efficiency (%)',40,100],['degradation','Annual usable energy loss (%)',0,20],['om','Annual O&M (₹ crore)',0,1e6],['buy','Charging tariff (₹/kWh)',0,1000],['sell','Discharge tariff (₹/kWh)',0,1000],['fixed','Separate annual fixed revenue (₹ crore)',0,1e6],['discount','Discount rate (%)',0,50],['escalation','Common annual escalation (%)',-10,30],['augmentation','Augmentation cost (₹ crore)',0,1e6],['augmentationYear','Augmentation year (0 = none)',0,40,true]
];
export const PROJECT_QUOTE_FIELDS=[
 ['unitPrice','Equipment / EPC quoted total (₹)',0,1e10],['freight','Total freight (₹)',0,1e10],['duties','Non-recoverable taxes / duties (₹)',0,1e10],['extra','Other scope adjustments (₹)',0,1e10],['discount','Discount (₹)',0,1e10],['warranty','Warranty months',0,600,true]
];
export const PROJECT_STATUSES=['unknown','yes','no'];
const obj=(v,label)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid '+label+'.');return v};
function txt(v,max,label,min=0){if(v==null)v='';if(typeof v!=='string'||v.trim().length<min||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))throw Error('Invalid '+label+'.');return v.trim()}
const state=v=>{if(!PROJECT_STATUSES.includes(v??'unknown'))throw Error('Invalid evidence status.');return v??'unknown'};
function numbers(v,fields){v=obj(v??{},'numeric assumptions');return Object.fromEntries(fields.map(([key,label,min,max,integer])=>{const s=txt(v[key],32,label);if(!s)return [key,''];const n=Number(s);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(label+' is outside the supported range.');return [key,String(n)]}))}
export function emptyProjectDraft(title=''){return {title,location:'',application:PROJECT_APPLICATIONS[0],description:'',sizing:{...Object.fromEntries(PROJECT_SIZING_FIELDS.map(([k])=>[k,''])),auxMw:'0',siteRetention:'100',pcsDerate:'100',downstreamEfficiency:'100'},finance:{...Object.fromEntries(PROJECT_FINANCE_FIELDS.map(([k])=>[k,''])),fixed:'0',escalation:'0',augmentation:'0',augmentationYear:'0'},tender:{recordId:'',reference:'',source:'',note:''},quotes:['A','B'].map(()=>({name:'',source:'',...Object.fromEntries(PROJECT_QUOTE_FIELDS.map(([k])=>[k,''])),spec:'unknown',scope:'unknown',current:'unknown'})),minWarranty:'',evidence:Object.fromEntries(PROJECT_EVIDENCE.map(([k])=>[k,{state:'unknown',reference:''}]))}}
export function validateProjectDraft(input){
 const v=obj(input,'project'),application=txt(v.application,60,'application',3);
 if(!PROJECT_APPLICATIONS.includes(application))throw Error('Choose a supported project application.');
 const tender=obj(v.tender??{},'tender');const recordId=txt(tender.recordId,100,'tender record');if(recordId&&!/^[a-zA-Z0-9_-]{1,100}$/.test(recordId))throw Error('Invalid tender record.');
 const source=txt(tender.source,500,'tender source');if(source){let u;try{u=new URL(source)}catch{throw Error('Tender source must be a HTTPS URL.')};if(u.protocol!=='https:'||u.username||u.password)throw Error('Tender source must be a HTTPS URL.')}
 if(!Array.isArray(v.quotes)||v.quotes.length!==2)throw Error('Enter exactly two comparison slots.');
 const quotes=v.quotes.map((q,i)=>{q=obj(q,'quotation');const ref=txt(q.source,300,'quotation evidence reference'),name=txt(q.name,100,'supplier name');const states={spec:state(q.spec),scope:state(q.scope),current:state(q.current)};if(Object.values(states).includes('yes')&&(!ref||!name))throw Error('Quote '+(i+1)+' needs a supplier name and evidence reference before a reviewed status.');return {name,source:ref,...numbers(q,PROJECT_QUOTE_FIELDS),...states}});
 const evidence=Object.fromEntries(PROJECT_EVIDENCE.map(([k,label])=>{const e=obj(v.evidence?.[k]??{},label),s=state(e.state),reference=txt(e.reference,400,label+' evidence');if(s==='yes'&&!reference)throw Error(label+' needs an evidence reference before it can be marked reviewed.');return [k,{state:s,reference}]}));
 const minWarranty=numbers({w:v.minWarranty},[['w','Minimum warranty months',0,600,true]]).w;
 const draft={title:txt(v.title,100,'project name',2),location:txt(v.location,120,'site location'),application,description:txt(v.description,1000,'project description'),sizing:numbers(v.sizing,PROJECT_SIZING_FIELDS),finance:numbers(v.finance,PROJECT_FINANCE_FIELDS),tender:{recordId,reference:txt(tender.reference,180,'tender reference'),source,note:txt(tender.note,500,'tender note')},quotes,minWarranty,evidence};
 if(new TextEncoder().encode(JSON.stringify(draft)).length>24000)throw Error('Project draft exceeds the supported size.');return draft;
}
export const projectQuoteScope=(draft,requested)=>[
 'Project review quotation — preliminary assessment only',
 'Project: '+draft.title,'Application: '+draft.application,'Site: '+(draft.location||'Not entered'),
 'AC delivery: '+(draft.sizing.mw&&draft.sizing.hours?draft.sizing.mw+' MW × '+draft.sizing.hours+' h':'Not entered'),
 'Tender reference: '+(draft.tender.reference||'Not entered'),
 'Requested review: '+txt(requested,1200,'review scope',10)
].join('\n');
