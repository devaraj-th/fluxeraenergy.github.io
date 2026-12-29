// All money values internally in INR; UI input cost values in INR crore (1e7).
// Deterministic, transparent screening models; never substitute for lender/engineer/issuer review.
export const MODEL_VERSION='2026-12-26.2';
export const CRORE=1e7;
function v(n,min,max,label,integer=false){
 if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw new Error(label+' must be '+(integer?'a whole number ':'')+'between '+min+' and '+max+'.');
 return n;
}
export function npv(rate,flows){
 if(!Number.isFinite(rate)||rate<=-1||!Array.isArray(flows)||!flows.length||!flows.every(Number.isFinite))throw Error('Invalid NPV inputs.');
 return flows.reduce((s,f,i)=>s+f/(1+rate)**i,0);
}
// Conventional cash flows only: one sign change, initial outlay. No fake IRR when no unique root.
export function irr(flows){
 if(flows[0]>=0||!flows.some(x=>x>0))return null;
 const signs=flows.filter(x=>x!==0).map(Math.sign);if(signs.slice(1).filter((s,i)=>s!==signs[i]).length!==1)return null;
 let low=-.999,high=100;
 if(Math.sign(npv(low,flows))===Math.sign(npv(high,flows)))return null;
 for(let i=0;i<150;i++){const mid=(low+high)/2;if(npv(mid,flows)>0)low=mid;else high=mid;}
 return (low+high)/2*100;
}
export function finance(x){
 const mw=v(x.mw,.001,10000,'Power'),duration=v(x.duration,.1,24,'Duration'),years=v(x.years,1,40,'Life',true);
 const cycles=v(x.cycles,0,5,'Cycles/day'),availability=v(x.availability,1,100,'Availability')/100,eff=v(x.efficiency,40,100,'Round-trip efficiency')/100;
 // Feasibility for a repeated daily schedule. Charging energy is AC discharge energy / RTE.
 // Omitted charge-power rating is an explicit symmetric-PCS screening assumption, not a guarantee.
 const chargeMw=v(x.chargeMw??mw,.001,10000,'AC charging power');
 const dischargeHours=duration*cycles,chargeHours=duration*cycles*mw/(eff*chargeMw);
 if(dischargeHours+chargeHours>24+1e-9)throw Error('Infeasible repeating daily dispatch: '+(dischargeHours+chargeHours).toFixed(2)+' hours of charge and discharge exceed 24 hours. Reduce cycles/duration, enter the actual charging power, or use the time-series model for a multi-day schedule.');
 const degradation=v(x.degradation,0,20,'Annual usable energy loss')/100;
 const capex=v(x.capex,.000001,1e7,'CAPEX')*CRORE,om=v(x.om,0,1e6,'Annual O&M')*CRORE;
 const buy=v(x.buy,0,1000,'Charging tariff'),sell=v(x.sell,0,1000,'Discharge tariff'),fixed=v(x.fixed,0,1e6,'Fixed annual revenue')*CRORE;
 const rate=v(x.discount,0,50,'Discount rate')/100,esc=v(x.escalation,-10,30,'Annual price escalation')/100;
 const aug=v(x.augmentation,0,1e6,'Augmentation cost')*CRORE,augYear=v(x.augmentationYear,0,years,'Augmentation year',true);
 if(aug>0&&augYear===0)throw Error('Choose an augmentation year if a cost is entered.');
 // Augmentation budget is a cash expense only; no assumed energy restoration.
 const rows=[];let cumulative=-capex,payback=null,costPV=capex,energyPV=0;
 for(let year=1;year<=years;year++){
  const retention=(1-degradation)**(year-1),energy=mw*duration*1000*cycles*365*availability*retention;
  const escalation=(1+esc)**(year-1),charge=energy/eff*buy*escalation,revenue=(energy*sell+fixed)*escalation,operations=om*escalation,
    replacement=year===augYear?aug:0,cash=revenue-charge-operations-replacement,df=(1+rate)**year;
  const before=cumulative;cumulative+=cash;if(payback===null&&before<0&&cumulative>=0&&cash>0)payback=year-1+(-before)/cash;
  costPV+=(charge+operations+replacement)/df;energyPV+=energy/df;
  rows.push({year,retention:retention*100,energyMwh:energy/1000,charge,operations,revenue,replacement,cash,cumulative});
 }
 const flows=[-capex,...rows.map(r=>r.cash)];
 return {rows,chargeMw,dischargeHours,chargeHours,cycleHours:dischargeHours+chargeHours,npv:npv(rate,flows),irr:irr(flows),payback,lcos:energyPV?costPV/energyPV:null,totalEnergyMwh:rows.reduce((s,r)=>s+r.energyMwh,0),firstYearCash:rows[0].cash,unleveredCash:cumulative};
}
export function life(x){
 const nameplate=v(x.nameplate,.001,1e6,'Nameplate capacity'),cycles=v(x.cycles,0,5,'Cycles/day'),dod=v(x.dod,1,100,'Depth of discharge')/100;
 const availability=v(x.availability,1,100,'Availability')/100,years=v(x.years,1,40,'Years',true),calendar=v(x.calendar,0,20,'Calendar annual loss')/100,
  cycle=v(x.cycleLoss,0,50,'Per 1000 EFC loss')/100,threshold=v(x.threshold,20,100,'Replacement threshold')/100,initial=v(x.initial,20,100,'Initial SOH')/100;
 const efc=cycles*365*availability*dod,ret=(t)=>initial*(1-calendar)**t*(1-cycle)**(efc*t/1000);
 let cross=null;if(initial<=threshold)cross=0;else if(ret(years)<=threshold){let a=0,b=years;for(let i=0;i<80;i++){const m=(a+b)/2;if(ret(m)>threshold)a=m;else b=m;}cross=(a+b)/2}
 const rows=Array.from({length:years+1},(_,year)=>({year,efc:efc*year,soh:100*ret(year),remainingMwh:nameplate*ret(year),usableMwh:nameplate*ret(year)*dod}));
 return {rows,efc,thresholdYear:cross,finalSoh:rows.at(-1).soh,finalUsable:rows.at(-1).usableMwh};
}
export const SECI_TIERS=[
 {name:'Tier I · ≤100 MWh',capacity:100,technical:10,turnover:27.9,working:23.25},
 {name:'Tier II · >100–300 MWh',capacity:300,technical:30,turnover:83.7,working:69.75},
 {name:'Tier III · >300–600 MWh',capacity:600,technical:60,turnover:167.4,working:139.5},
 {name:'Tier IV · >600–1,000 MWh',capacity:1000,technical:100,turnover:279,working:232.5},
 {name:'Tier V · >1,000–5,000 MWh',capacity:5000,technical:500,turnover:1395,working:1162.5},
 {name:'Tier VI · >5,000–10,000 MWh',capacity:10000,technical:2000,turnover:5580,working:4650}
];
export const NGEL_BLOCKS=[{id:'B-1',mwh:4980,mw:1245},{id:'B-2',mwh:5000,mw:1250},{id:'B-3',mwh:4840,mw:1210}];
const gate=(label,required,provided,status)=>({label,required,provided,status});
function metric(label,requirement,provided,unit,strict=false){
 if(provided===null||provided===undefined)return gate(label,(strict?'> ':'≥ ')+requirement+' '+unit,'Not provided','unknown');
 v(provided,-1e9,1e9,label);return gate(label,(strict?'> ':'≥ ')+requirement+' '+unit,provided+' '+unit,(strict?provided>requirement:provided>=requirement)?'met':'gap');
}
function evidence(label,choice){if(!['yes','no','unknown'].includes(choice))throw Error('Invalid evidence option.');return gate(label,'Documented evidence',choice==='yes'?'Declared available':choice==='no'?'Missing':'Not reviewed',choice==='yes'?'met':choice==='no'?'gap':'unknown');}
function screening(gates,deadline,now){
 const complete=gates.every(g=>g.status==='met'),gap=gates.some(g=>g.status==='gap'),elapsed=new Date(now).getTime()>new Date(deadline).getTime();
 return {gates,elapsed,conclusion:elapsed?'Published snapshot deadline elapsed — confirm extensions before proceeding':gap?'Screened requirement gap — resolve before proceeding':complete?'Screened checks met — independent document and issuer review still required':'Incomplete evidence — eligibility cannot be concluded'};
}
export function eligibility(x,now=new Date()){
 if(x.tender==='seci'){
  const t=SECI_TIERS[v(x.tier,0,5,'Tier',true)];
  const gates=[metric('Admissible completed/supplied or firm-order route experience',t.technical,x.technical,'MWh'),metric('Minimum average annual turnover',t.turnover,x.turnover,'₹ crore'),metric('Working capital / admissible line of credit',t.working,x.working,'₹ crore'),metric('Last financial year net worth',0,x.netWorth,'₹ crore',true),evidence('Eligibility route reviewed (manufacturing or completed integration)',x.routeEvidence),evidence('Company, audited financial and supporting client evidence',x.companyEvidence),evidence('Current amendment, submission and legal declarations reviewed',x.latestEvidence)];
  return {...screening(gates,'2026-12-31T18:00:00+05:30',now),title:t.name,source:'https://www.seci.co.in/tender-details/Ymt_',amendment:'https://www.seci.co.in/uploads/tenders/Amendment-01_to_the_RfE.pdf',reference:'SECI/C&P/OP/11/0009/26-28',edition:'26 December 2026; RfE 17 Nov; Amendment 01 dated 24 Dec, published 25 Dec; upper limit corrected',scope:'Single-entity preliminary screen, Amendment 01 items 3, 8–10 (24 Dec 2026); Tier VI upper limit 10,000 MWh. Check applicable local-content rules and offline submission. No affiliate, consortium, exemptions, manufacturing throughput or document interpretation; the current issuer documents control.'};
 }
 if(x.tender==='ngel'){
  if(!Array.isArray(x.blocks)||!x.blocks.length||new Set(x.blocks).size!==x.blocks.length||x.blocks.some(id=>!NGEL_BLOCKS.some(b=>b.id===id)))throw Error('Select one or more complete blocks.');
  const blocks=NGEL_BLOCKS.filter(b=>x.blocks.includes(b.id)),mwh=blocks.reduce((s,b)=>s+b.mwh,0);
  const gates=[metric('Minimum average annual turnover (bidder route)',Math.round(mwh*.16*100)/100,x.turnover,'₹ crore'),evidence('Lawful access to detailed bid package before cutoff or valid extension',x.accessEvidence),evidence('Current qualifying OEM/experience route checked against actual documents',x.routeEvidence),evidence('Full technical, net worth, security, financial, NDA and declaration review',x.latestEvidence)];
  return {...screening(gates,'2027-01-07T15:00:00+05:30',now),title:blocks.map(b=>b.id).join(' + ')+' · '+mwh.toLocaleString('en-IN')+' MWh',source:'https://ntpctender.ntpc.co.in/NITDetails/NITs/30588',reference:'NGEL-CS-BESS-004(EPC1)-9',edition:'29 December 2026; public NIT schedule rechecked / IFB, detailed package NDA-restricted',scope:'Public-source partial screen only; no full bid document review. Public listing shows document sale/download through 30 Dec 2026 at 17:00 IST; bids due 7 Jan 2027 at 15:00 IST, opening 15:30 IST. Confirm authorized access and controlling schedule.'};
 }
 throw Error('Select a supported tender.');
}
// Prebid scope checklist, all entries user-asserted; unknown and gap never silently become compliant.
export const PREBID_CHECKS=['AC power, discharge duration and delivery point','Dispatch duty profile, availability and cycle assumptions','Grid connection, site and interface scope','Safety, ambient conditions and fire protection requirements','Degradation, warranty, augmentation and acceptance tests','EPC scope, O&M, taxes and delivery programme','Commercial terms, liquidated damages and security','Approved budget, financing and bid decision authority'];
export function readiness(statuses){
 if(!Array.isArray(statuses)||statuses.length!==PREBID_CHECKS.length)throw Error('Complete the checklist.');
 const gates=PREBID_CHECKS.map((label,i)=>evidence(label,statuses[i]));return {gates,ready:gates.filter(g=>g.status==='met').length,gaps:gates.filter(g=>g.status==='gap').length,unknown:gates.filter(g=>g.status==='unknown').length};
}
export function compareBids(x){
 const mw=v(x.mw,.001,1e4,'Required MW'),mwh=v(x.mwh,.001,1e6,'Required MWh'),years=v(x.years,1,40,'Comparison years',true),warranty=v(x.warranty,0,40,'Minimum warranty years'),rate=v(x.discount,0,50,'Discount rate')/100;
 if(!Array.isArray(x.bids)||x.bids.length<2||x.bids.length>4)throw Error('Compare 2 to 4 bids.');
 const rows=x.bids.map((b,i)=>{
  const power=v(b.mw,0,1e4,'Bid power'),energy=v(b.mwh,0,1e6,'Bid delivered energy'),
   capex=v(b.capex,0,1e7,'Quoted EPC price')*CRORE,missing=v(b.scopeCost,0,1e7,'Additional scope estimate')*CRORE,om=v(b.om,0,1e6,'Annual O&M')*CRORE,aug=v(b.augmentation,0,1e6,'Augmentation')*CRORE,
   augYear=v(b.augmentationYear,0,years,'Augmentation year',true),w=v(b.warranty,0,40,'Warranty');
  if(aug>0&&augYear===0)throw Error('Specify augmentation year for bid '+(i+1)+'.');
  const gs=[metric('Power',mw,power,'MW'),metric('AC energy',mwh,energy,'MWh'),metric('Warranty',warranty,w,'years'),evidence('Mandatory technical/safety compliance checked',b.compliance),evidence('Scope/exclusions and cost estimate checked',b.scope)];
  const cost=capex+missing+Array.from({length:years},(_,j)=>om/(1+rate)**(j+1)).reduce((s,f)=>s+f,0)+(aug?aug/(1+rate)**augYear:0),status=gs.some(g=>g.status==='gap')?'gap':gs.some(g=>g.status==='unknown')?'unknown':'met';
  return {name:b.name||'Bid '+(i+1),cost,capex,missing,energy,power,warranty:w,perKwh:energy>0?cost/(energy*1000):null,gates:gs,status};
 });
 const rank=rows.filter(r=>r.status==='met').sort((a,b)=>a.cost-b.cost);
 return {rows,lowestScreened:rank[0]?.name||null};
}
export function pack(x){
 const cellV=v(x.cellV,.1,20,'Nominal cell voltage'),cellAh=v(x.cellAh,.01,2000,'Cell capacity'),targetV=v(x.targetV,.1,1500,'Target nominal voltage'),targetAh=v(x.targetAh,.01,100000,'Target capacity');
 const series=Math.ceil(targetV/cellV),parallel=Math.ceil(targetAh/cellAh),cells=series*parallel;if(cells>1e6)throw Error('Cell count exceeds screening range.');
 return {series,parallel,cells,voltage:series*cellV,ah:parallel*cellAh,kwh:series*cellV*parallel*cellAh/1000};
}
export function recycling(x){
 const mass=v(x.mass,.001,1e7,'Battery mass'),handling=v(x.handling,0,1e9,'Handling / logistics cost');
 if(!Array.isArray(x.materials)||!x.materials.length||x.materials.length>6)throw Error('Enter materials.');
 let totalPct=0;const rows=x.materials.map(m=>{const fraction=v(m.fraction,0,100,'Mass fraction'),recovery=v(m.recovery,0,100,'Recovery yield'),price=v(m.price,0,1e7,'Assumed net price');totalPct+=fraction;const kg=mass*fraction/100*recovery/100;return {name:m.name,recoveredKg:kg,value:kg*price};});
 if(totalPct>100.000001)throw Error('Total material mass fractions cannot exceed 100%.');
 const gross=rows.reduce((s,r)=>s+r.value,0);return {rows,gross,net:gross-handling,recoveredKg:rows.reduce((s,r)=>s+r.recoveredKg,0)};
}
