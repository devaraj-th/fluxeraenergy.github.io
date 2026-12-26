// Screening methods and provenance; no standard, OEM or engineering certification implied.
import {CRORE,npv,irr} from './engineering-tools.mjs';
export const ASSURANCE_EDITION='2026-12-26.2';
export const SOURCES={
 planning:['IEC 62933-3-1:2025 – EES planning and performance assessment','https://webstore.iec.ch/en/publication/75427'],
 design:['IEC TR 62933-3-200:2025 – EES design principles','https://webstore.iec.ch/en/publication/85023'],
 performance:['IEC 62933-2-1:2017 – unit parameters and testing','https://webstore.iec.ch/en/publication/27124'],
 tests:['IEC TS 62933-2-3:2023 – site-specific performance tests','https://webstore.iec.ch/en/publication/77334'],
 safety:['IEC 62933-5-2:2025 – electrochemical grid EES safety','https://webstore.iec.ch/en/publication/68297'],
 lithium:['IEC 62619:2022 – industrial secondary lithium safety','https://webstore.iec.ch/en/publication/64073'],
 ess:['IEC 63056:2020 – secondary lithium cells/batteries for EES','https://webstore.iec.ch/en/publication/29224'],
 protocol:['PNNL/Sandia SAND2016-3078 R – storage performance measurement protocol','https://sandia.gov/ess-ssl/publications/SAND2016-3078R.pdf'],
 sam:['NREL SAM 2024-12-12 – dispatch and financial model documentation','https://sam.nrel.gov/images/web_page_files/sam-help-2024-12-12.pdf'],
 life:['NREL SAM 2025-04-16 – cycle and calendar degradation model documentation','https://sam.nrel.gov/images/web_page_files/sam-help-2025-4-16.pdf#page=344'],
 cea:['CEA – electricity safety regulations and amendments (check effective dates)','https://cea.nic.in/regulations-subcategory/319e134b-14e8-4629-9ef8-ff1c5c4e86bd?lang=en'],
 grid:['CEA – technical standards for grid connectivity','https://www.cea.nic.in/regulations-subcategory/3e846fd1-20fe-4964-8c2e-b15aef3aa712?lang=en'],
 bis:['BIS – Indian EES standards catalogue (verify current adoption)','https://www.services.bis.gov.in/php/BIS_2.0/bisconnect/pow_new/Pow/download_pow_pdf_dept_commtt/71/383/'],
 waste:['CPCB – battery waste management / registration SOP','https://cpcb.nic.in/uploads/hwmd/BR_SOP.pdf'],
 ul:['UL – energy storage testing and certification','https://www.ul.com/services/energy-storage-system-testing-and-certification'],
 ulfire:['UL 9540A – thermal runaway propagation test method','https://www.ul.com/offerings/ul-9540a-test-method'],
 seci:['SECI RfE Amendment 01 – items 3, 8–10; Tier VI cap 10,000 MWh','https://www.seci.co.in/uploads/tenders/Amendment-01_to_the_RfE.pdf'],
 secirfe:['SECI supplier empanelment – official RfE listing','https://www.seci.co.in/tender-details/Ymt_'],
 eve:['EVE LF280K – manufacturer product announcement (not a curve dataset)','https://www.evebattery.com/en/news-1510'],
 catl:['CATL Naxtra – OEM announcement; not a stationary ESS curve','https://www.catl.com/en/news/6563.html']
};
const method=(formulas,sources,limitations)=>({formulas,sources,limitations});
export const METHODS={
 'bess-calculator':method(['Net delivered energy = MW × hours. Gross AC energy = net + separately metered auxiliary MW × hours.','DC MWh = gross AC MWh × (1 + contingency) / (SOC window × discharge-path efficiency × EOL retention × site retention).','PCS nameplate MW = (net MW + external auxiliary MW) / (downstream efficiency × PCS site derating). Round up to actual module sizes if supplied. CAPEX = selected DC kWh × unit rate + selected PCS kW × unit rate + balance of plant.'],['planning','design','performance','protocol'], 'All factors are fractions. Define a common AC delivery boundary; do not count the same losses twice. No reactive power, fault, protection, thermal, grid or safety design.'),
 'bess-financial-calculator':method(['Daily charge + discharge hours = duration × cycles × (1 + discharge MW / (RTE × charge MW)); must be ≤24.','Annual AC kWh = MW × hours × 1,000 × cycles × 365 × availability × retention. NPV = sum of discounted net cash flows; LCOS = PV of CAPEX, charging, O&M and augmentation divided by PV of delivered kWh.','Hourly stored DC energy: E_next = E + charge AC MWh × ηc − discharge AC MWh / ηd; enforce SOC and MW bounds each hour. Standby auxiliaries priced separately.'],['sam','protocol','performance'],'Pre-tax, unlevered screening; no tax, debt, optimization, uncertainty, ancillary settlement or guaranteed prices. Hourly simulation uses user-provided dispatch and tariffs, repeated each year.'),
 'battery-life-cycle':method(['Annual EFC = cycles/day × 365 × availability × DoD. Scenario SOH = initial SOH × (1 − calendar loss)^years × (1 − cycle loss)^(EFC/1000).','OEM curve mode linearly interpolates supplied cycle and calendar retention curves, taking the lower of their two retention estimates at each year. No extrapolation.'],['life','performance','lithium','eve','catl'],'Chemistry alone does not establish lifetime or safety. OEM-model inputs need actual source, conditions, revision and qualified review. Combined curve method inspired by SAM custom curves, not a SAM reproduction.'),
 'tender-eligibility':method(['Numeric gates: compare documented admissible values with issuer thresholds. Unknown or missing evidence is never a pass.','SECI Tier VI >5,000–10,000 MWh per Amendment 01. Experience ≥2,000 MWh; MAAT ≥₹5,580 crore; working capital ≥₹4,650 crore.'],['seci','secirfe'],'Published snapshot only; confirm every current amendment, clarification, submission procedure and bidder-route eligibility with issuer. NGEL restricted package not independently re-reviewed.'),
 'prebid-review':method(['Review each extracted requirement against its document/page evidence. Unresolved or missing evidence remains an open gap; no automatic approval.'],['planning','design','tests','safety'],'Sources provide relevant engineering scope, not a substitute for the actual RFP or licensed clauses.'),
 'bid-evaluation':method(['Apply mandatory evidence gates before financial ranking. Compare like-for-like normalized cost and scope; missing data are not assumed zero.'],['planning','tests','sam'],'Technical and commercial evaluation requires actual bid evidence, warranties and an independent evaluator.'),
 'battery-pack-calculator':method(['Series count = ceil(target nominal V / cell nominal V); parallel count = ceil(target Ah / cell Ah). Nominal energy = series × parallel × cell V × cell Ah.'],['lithium','ess'],'Arithmetic only; rounded voltage can exceed target. Verify voltage limits, current, protection, cell safety and BMS with a qualified designer. Lithium standards do not automatically apply to sodium-ion.'),
 'recycling-value-calculator':method(['Recovered material kg = input mass × material fraction × recovery yield; value = recovered kg × entered net realised price; subtract entered costs.'],['waste'],'Illustrative mass balance, not a recycling yield guarantee, waste classification, treatment process or EPR certificate.'),
 'decision-center':method(['Apply the BESS sizing and financial methodology, followed by evidence gates and like-for-like landed quote comparison. Quote total = quantity × unit price + entered freight, duty and other costs − discount.'],['planning','performance','protocol','sam'],'Keep scope, delivery boundary and data assumptions consistent across screens; no independent approval or certified specification.'),
 'home-energy':method(['Use the stated consumption, tariff and equipment assumptions to screen household energy needs.'],['planning','cea'],'Consumer screening only; obtain actual bills, equipment data and local installer review.'),
 'standards-evidence':method(['Scope screening by application, jurisdiction and chemistry; evidence status is declared, never automatically compliant.'],['planning','safety','lithium','cea','grid','bis','waste','ul','ulfire'],'Applicability is provisional; licensed full texts, local legal requirements and qualified evidence review determine actual obligations.')
};
export function methodForTitle(title){
 const s=title.toLowerCase();return s.includes('dispatch')||s.includes('financial')?'bess-financial-calculator':s.includes('lifecycle')||s.includes('life cycle')||s.includes('oem')?'battery-life-cycle':s.includes('eligibility')?'tender-eligibility':s.includes('pre-bid')||s.includes('prebid')?'prebid-review':s.includes('bid comparison')||s.includes('bid evaluation')?'bid-evaluation':s.includes('pack')?'battery-pack-calculator':s.includes('recycling')?'recycling-value-calculator':s.includes('decision')?'decision-center':s.includes('standards')?'standards-evidence':s.includes('sizing')?'bess-calculator':null;
}
export function methodRows(key){const m=METHODS[key];return m?[['Method edition',ASSURANCE_EDITION],...m.formulas.map(f=>['Formula/method',f]),...m.sources.map(k=>['Reference',...SOURCES[k]]),['Method limitations',m.limitations]]:[]}
function num(n,min,max,label,whole=false){if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(whole&&!Number.isInteger(n)))throw Error(label+' must be between '+min+' and '+max+'.');return n}
function parse(text,header,max){if(typeof text!=='string'||text.length>1500000)throw Error('Invalid or excessively large CSV.');let lines=text.trim().split(/\r?\n/).filter(x=>x.trim());if(lines[0]?.trim().toLowerCase()===header)lines.shift();if(!lines.length||lines.length>max)throw Error('Enter 1–'+max+' data rows.');return lines.map((line,i)=>{const cells=line.split(',').map(s=>s.trim());if(cells.some(s=>!s||!Number.isFinite(Number(s))))throw Error('Invalid numeric CSV row '+(i+1));return cells.map(Number)})}
export function parseDispatchCSV(text){return parse(text,'power_mw,buy_inr_kwh,sell_inr_kwh',8760).map((r,i)=>{if(r.length!==3)throw Error('Expected three columns at row '+(i+1));return {power:num(r[0],-10000,10000,'Requested MW'),buy:num(r[1],-1000,1000,'Buy tariff'),sell:num(r[2],-1000,1000,'Sell tariff')}})}
export function simulateDispatch(x,profile){
 const cap=num(x.capacity,.001,1e6,'DC capacity'),min=num(x.minSoc,0,99,'Minimum SOC')/100,max=num(x.maxSoc,1,100,'Maximum SOC')/100;
 if(max<=min)throw Error('Maximum SOC must exceed minimum SOC.');
 const c=num(x.chargeMw,.001,10000,'Charge rating'),d=num(x.dischargeMw,.001,10000,'Discharge rating'),ec=num(x.chargeEff,40,100,'Charge efficiency')/100,ed=num(x.dischargeEff,40,100,'Discharge efficiency')/100,aux=num(x.auxMw,0,10000,'External auxiliary MW');
 const years=num(x.years,1,40,'Years',true),loss=num(x.degradation,0,20,'Annual DC capacity reduction')/100,rate=num(x.discount,0,50,'Discount')/100,esc=num(x.escalation,-10,30,'Escalation')/100;
 const capex=num(x.capex,.000001,1e7,'CAPEX')*CRORE,om=num(x.om,0,1e6,'O&M')*CRORE;
 if(!Array.isArray(profile)||profile.length<1||profile.length>8760||8760%profile.length!==0)throw Error('Provide a full 8,760-hour year, or a repeatable profile whose length divides 8,760 exactly.');
 profile.forEach(p=>{num(p.power,-10000,10000,'Requested MW');num(p.buy,-1000,1000,'Buy tariff');num(p.sell,-1000,1000,'Sell tariff')});
 let e=cap*min,pvCost=capex,pvEnergy=0,cumulative=-capex,payback=null;const rows=[],hourly=[];
 for(let year=1;year<=years;year++){
  const capacity=cap*(1-loss)**(year-1),lo=capacity*min,hi=capacity*max,discarded=Math.max(0,e-hi);e=Math.max(lo,Math.min(e,hi));const start=e;
  let charge=0,discharge=0,unserved=0,clippedCharge=0,chargeCost=0,revenue=0,auxCost=0;const tariff=(1+esc)**(year-1);
  for(let h=0;h<8760;h++){
   const p=profile[h%profile.length];let ch=0,dis=0;
   if(p.power<0){ch=Math.min(-p.power,c,Math.max(0,hi-e)/ec);e+=ch*ec;clippedCharge+=-p.power-ch;}
   if(p.power>0){dis=Math.min(p.power,d,Math.max(0,e-lo)*ed);e-=dis/ed;unserved+=p.power-dis;}
   charge+=ch;discharge+=dis;chargeCost+=ch*1000*p.buy*tariff;revenue+=dis*1000*p.sell*tariff;auxCost+=aux*1000*p.buy*tariff;
   if(year===1)hourly.push({hour:h+1,requested:p.power,charge:ch,discharge:dis,stored:e,soc:e/capacity*100,buy:p.buy,sell:p.sell});
  }
  const operations=om*tariff,cash=revenue-chargeCost-auxCost-operations,df=(1+rate)**year;
  pvCost+=(chargeCost+auxCost+operations)/df;pvEnergy+=discharge*1000/df;
  if(payback===null&&cumulative<0&&cumulative+cash>=0&&cash>0)payback=year-1-cumulative/cash;
  cumulative+=cash;rows.push({year,capacity,start,end:e,discarded,charge,discharge,unserved,clippedCharge,chargeCost,auxCost,revenue,operations,cash,cumulative,balanceError:e-start-charge*ec+discharge/ed});
 }
 const flows=[-capex,...rows.map(r=>r.cash)];return {rows,hourly,npv:npv(rate,flows),irr:irr(flows),lcos:pvEnergy?pvCost/pvEnergy:null,payback};
}
export function parseCurve(text){const rows=parse(text,'elapsed,retention_pct',10000);if(rows.length<2||rows[0].length!==2||rows[0][0]!==0||rows[0][1]!==100)throw Error('Curve must start at 0,100 and have at least two rows.');let previous=-1,last=100;for(const r of rows){if(r.length!==2||r[0]<=previous||r[1]<0||r[1]>last)throw Error('Curve elapsed values must increase and retention must not increase or become negative.');previous=r[0];last=r[1]}return rows}
function interpolate(curve,t){if(t>curve.at(-1)[0])return null;const i=curve.findIndex(p=>p[0]>=t);if(i===0)return curve[0][1];const a=curve[i-1],b=curve[i];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]);}
export function assessOEMCurve(x,cycle,calendar){if(!['LFP','NMC','Sodium-ion'].includes(x.chemistry))throw Error('Select a chemistry.');for(const k of ['maker','model','source','revision','conditions'])if(typeof x[k]!=='string'||x[k].trim().length<2)throw Error('Enter OEM '+k+' evidence.');
 const efc=num(x.cycles,0,5,'Cycles/day')*365*num(x.availability,1,100,'Availability')/100*num(x.dod,1,100,'DoD')/100;
 const years=num(x.years,1,40,'Years',true),threshold=num(x.threshold,20,100,'Threshold'),rows=[];
 // Revalidate curves at the API boundary as well as on CSV import.
 const check=c=>parseCurve(c.map(r=>r.join(',')).join('\n'));cycle=check(cycle);calendar=check(calendar);
 for(let year=0;year<=years;year++){const a=interpolate(cycle,year*efc),b=interpolate(calendar,year);rows.push({year,efc:year*efc,cycle:a,calendar:b,retention:a===null||b===null?null:Math.min(a,b)})}
 return {efc,rows,thresholdYear:rows.find(r=>r.retention!==null&&r.retention<=threshold)?.year??null,coveredThrough:rows.filter(r=>r.retention!==null).at(-1)?.year??0};
}
export function applicability(application,jurisdiction,chemistry){
 if(!['grid','industrial','residential','EV','recycling'].includes(application)||!['India','US/Canada','Other'].includes(jurisdiction)||!['LFP','NMC','Sodium-ion'].includes(chemistry))throw Error('Invalid applicability selection.');
 const keys=[];if(application==='grid')keys.push('planning','design','performance','tests','safety');if(['industrial','residential','grid'].includes(application)&&chemistry!=='Sodium-ion')keys.push('lithium','ess');
 if(jurisdiction==='India'){if(application!=='recycling'&&application!=='EV')keys.push('cea','bis');if(application==='grid')keys.push('grid');keys.push('waste');}
 if(jurisdiction==='US/Canada'&&['industrial','residential','grid'].includes(application))keys.push('ul','ulfire');
 if(application==='EV'&&jurisdiction!=='India')keys.push(...[]); // EV standards depend on vehicle, market and battery classification.
 return [...new Set(keys)].map(key=>({key,title:SOURCES[key][0],url:SOURCES[key][1],state:'Evidence required',scope:'Candidate reference; verify edition, legal applicability, project documents and evidence.'}));
}
