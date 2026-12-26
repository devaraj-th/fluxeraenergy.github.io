import assert from 'node:assert/strict';
import {finance,life,npv,irr,eligibility,compareBids,readiness,pack,recycling,SECI_TIERS,PREBID_CHECKS} from '../data/engineering-tools.mjs';
import {contentQuality,tenderState,validDay,indiaDay} from '../data/content-quality.mjs';
const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,'Expected '+a+' ~ '+b);
near(npv(.1,[-100,110]),0);near(irr([-100,110]),10);assert.equal(irr([-100,200,-120]),null);assert.equal(irr([-100,-10]),null);
const assumptions={mw:1,duration:1,years:2,cycles:1,availability:100,efficiency:100,degradation:0,capex:1,om:0,buy:0,sell:10,fixed:0,discount:0,escalation:0,augmentation:0,augmentationYear:0};
let f=finance(assumptions);near(f.rows[0].energyMwh,365);near(f.rows[0].cash,3650000);near(f.npv,-2700000);near(f.lcos,10000000/(365000*2));assert.equal(f.payback,null);
f=finance({...assumptions,sell:40});near(f.payback,10000000/14600000);assert(f.irr>0);assert.equal(finance({...assumptions,cycles:0}).lcos,null);
f=finance({...assumptions,efficiency:50,buy:2,degradation:10,augmentation:.1,augmentationYear:2});near(f.rows[0].charge,1460000);near(f.rows[1].energyMwh,328.5);near(f.rows[1].replacement,1000000);
assert.throws(()=>finance({...assumptions,mw:NaN}));assert.throws(()=>finance({...assumptions,years:2.5}));assert.throws(()=>finance({...assumptions,augmentation:1,augmentationYear:0}));
const li={nameplate:40,initial:100,cycles:1,dod:100,availability:100,calendar:0,cycleLoss:0,threshold:80,years:10};
let l=life(li);near(l.efc,365);near(l.finalSoh,100);assert.equal(l.thresholdYear,null);
l=life({...li,calendar:10,cycleLoss:0});near(l.finalSoh,100*.9**10);near(l.thresholdYear,Math.log(.8)/Math.log(.9));assert.equal(life({...li,initial:80}).thresholdYear,0);assert.throws(()=>life({...li,dod:0}));
const base={tender:'seci',tier:0,technical:10,turnover:27.90,working:23.25,netWorth:1,routeEvidence:'yes',companyEvidence:'yes',latestEvidence:'yes'};
const today=new Date('2026-12-25T00:00:00+05:30');
let e=eligibility(base,today);assert(e.gates.every(g=>g.status==='met'));assert(e.conclusion.includes('independent'));assert(eligibility({...base,netWorth:0},today).gates.some(g=>g.status==='gap'));
assert(eligibility({...base,technical:null},today).gates.some(g=>g.status==='unknown'));assert(eligibility(base,new Date('2026-12-31T18:01:00+05:30')).elapsed);for(let t=0;t<SECI_TIERS.length;t++){const tier=SECI_TIERS[t];assert(eligibility({...base,tier:t,technical:tier.technical,turnover:tier.turnover,working:tier.working},today).gates.every(g=>g.status==='met'));}
e=eligibility({tender:'ngel',blocks:['B-1','B-3'],turnover:1571.2,accessEvidence:'no',routeEvidence:'unknown',latestEvidence:'yes'},today);assert(e.gates.some(g=>g.status==='gap'));assert(e.scope.includes('partial'));assert.throws(()=>eligibility({tender:'ngel',blocks:['B-1','B-1']},today));
assert.equal(readiness(PREBID_CHECKS.map(()=> 'unknown')).unknown,8);assert.throws(()=>readiness(['yes']));
const bid={name:'A',mw:10,mwh:40,capex:50,scopeCost:0,om:1,augmentation:0,augmentationYear:0,warranty:10,compliance:'yes',scope:'yes'};
const common={mw:10,mwh:40,years:10,discount:0,warranty:10};
let c=compareBids({...common,bids:[bid,{...bid,name:'B',capex:45,scopeCost:6}]});assert.equal(c.lowestScreened,'A');near(c.rows[0].cost,600000000);near(c.rows[1].cost,610000000);
c=compareBids({...common,bids:[{...bid,compliance:'unknown'},{...bid,name:'B',mwh:39}]});assert.equal(c.lowestScreened,null);
c=compareBids({...common,bids:[bid,{...bid,name:'B',capex:10,compliance:'no'}]});assert.equal(c.lowestScreened,'A');
let p=pack({cellV:3.2,cellAh:100,targetV:48,targetAh:201});assert.equal(p.series,15);assert.equal(p.parallel,3);near(p.kwh,14.4);
let r=recycling({mass:1000,handling:500,materials:[{name:'A',fraction:20,recovery:80,price:50}]});near(r.recoveredKg,160);near(r.net,7500);
assert.throws(()=>recycling({mass:1000,handling:0,materials:[{name:'A',fraction:90,recovery:80,price:50},{name:'B',fraction:90,recovery:80,price:50}]}));
assert.equal(indiaDay(new Date('2026-12-24T20:00:00Z')),'2026-12-25');assert.equal(tenderState('2026-12-24',today),'elapsed');assert.equal(tenderState('2026-12-25',today),'today');assert.equal(tenderState('2026-12-26',today),'future');assert.equal(tenderState('2026-02-30',today),'unknown');assert.equal(validDay('2024-02-29'),true);
const q=contentQuality([{id:'t',title:'Tender',kind:'tenders',status:'published',verified:true,meta:{deadline:'2026-12-24',reference:'X',source:'https://example.test',verified_on:'2026-12-25'}},{id:'d',title:'Demo',kind:'marketplace',status:'published',demo:true,verified:true,meta:{}}],today);
assert.equal(q.modules.find(m=>m.kind==='marketplace').published,0);assert(q.issues[0].reasons.some(s=>s.includes('elapsed')));
// Deterministic scenario sweeps: no non-finite results, monotonic throughput/cost, bounded capacity.
for(let i=1;i<=200;i++){const x={...assumptions,mw:i/10,cycles:(i%50)/10,availability:50+i%51,efficiency:40+i%61,discount:i%51,degradation:i%21,years:1+i%40};const a=finance(x);assert(Number.isFinite(a.npv));assert(a.lcos===null||Number.isFinite(a.lcos));const b=finance({...x,sell:x.sell+1});assert(b.npv>=a.npv-1e-8);assert(a.rows.every(r=>r.energyMwh>=0));}
console.log('Engineering test suite passed: hand-calculated NPV/IRR/payback/LCOS, degradation, all six SECI tiers, NDA-limited NGEL, hard gates, bid cost normalization, pack arithmetic, recycling mass balance, date filters and 200 scenario sweeps.');
