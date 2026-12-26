import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {sizeBess} from '../data/bess-sizing.mjs';
import {finance,SECI_TIERS,eligibility} from '../data/engineering-tools.mjs';
import {simulateDispatch,parseDispatchCSV,assessOEMCurve,parseCurve,applicability,METHODS,methodRows} from '../data/engineering-assurance.mjs';
const near=(a,b,t=1e-7)=>assert(Math.abs(a-b)<t,`Expected ${a} ~ ${b}`);
const input={mw:100,hours:4,soc:90,efficiency:95,retention:80,margin:0,batteryPerKwh:0,pcsPerKw:0,bopLakh:0};
const basic=sizeBess(input);near(basic.dcMwh,584.7953216374269);
const advanced=sizeBess({...input,auxMw:2,siteRetention:90,pcsDerate:90,downstreamEfficiency:98,blockMwh:5,pcsUnitMw:2.5});
near(advanced.grossAcMwh,408);near(advanced.dcMwh,408/(.9*.95*.8*.9));near(advanced.pcsNameplateMw,102/(.98*.9));assert.equal(advanced.batteryBlocks,133);assert.equal(advanced.pcsUnits,47);
assert.throws(()=>sizeBess({...input,blockMwh:0}));
const fin={mw:10,duration:4,years:1,cycles:1,availability:100,efficiency:80,degradation:0,capex:1,om:0,buy:2,sell:5,fixed:0,discount:0,escalation:0,augmentation:0,augmentationYear:0};
near(finance(fin).cycleHours,9);assert.throws(()=>finance({...fin,cycles:3}),/Infeasible/);assert.throws(()=>finance({...fin,chargeMw:1}),/Infeasible/);near(finance({...fin,cycles:3,chargeMw:20}).cycleHours,19.5);
assert.deepEqual([SECI_TIERS[5].capacity,SECI_TIERS[5].technical,SECI_TIERS[5].turnover,SECI_TIERS[5].working],[10000,2000,5580,4650]);
assert.match(SECI_TIERS[5].name,/10,000/);
const x={capacity:2,minSoc:0,maxSoc:100,chargeMw:1,dischargeMw:1,chargeEff:100,dischargeEff:100,auxMw:0,years:1,degradation:0,discount:0,escalation:0,capex:1,om:0};
const r=simulateDispatch(x,parseDispatchCSV('power_mw,buy_inr_kwh,sell_inr_kwh\n-1,2,5\n1,2,5'));
near(r.rows[0].charge,4380);near(r.rows[0].discharge,4380);near(r.rows[0].cash,13140000);near(r.npv,3140000);near(r.rows[0].balanceError,0);
const clipped=simulateDispatch({...x,capacity:1,chargeEff:80,dischargeEff:80},parseDispatchCSV('1,2,5\n-2,2,5'));
near(clipped.hourly[0].discharge,0);near(clipped.hourly[1].charge,1);near(clipped.hourly[2].discharge,.64);assert(clipped.rows[0].unserved>0);near(clipped.rows[0].balanceError,0,1e-6);
const multi=simulateDispatch({...x,years:3,degradation:10,auxMw:.1},parseDispatchCSV('-1,2,5\n1,2,5'));near(multi.rows[2].capacity,1.62);for(const a of multi.rows){near(a.balanceError,0,1e-6);near(a.auxCost,1752000)}
assert.throws(()=>simulateDispatch(x,parseDispatchCSV('1,2,5\n1,2,5\n1,2,5\n1,2,5\n1,2,5\n1,2,5\n1,2,5')),/divides/);
assert.throws(()=>parseDispatchCSV('NaN,2,5'));
assert.throws(()=>parseCurve('0,100\n1,101'));
assert.throws(()=>parseCurve('0,100\n1,90\n1,85'));
const curve=parseCurve('0,100\n1000,80'),calendar=parseCurve('0,100\n5,90');
for(const chemistry of ['LFP','NMC','Sodium-ion']){
 const l=assessOEMCurve({chemistry,maker:'Fixture OEM',model:'Fixture model',source:'QA fixture only',revision:'QA v1',conditions:'Synthetic test conditions',cycles:1,availability:100,dod:100,years:6,threshold:90},curve,calendar);
 near(l.rows[1].retention,92.7);near(l.rows[2].retention,85.4);assert.equal(l.rows[3].retention,null);assert.equal(l.coveredThrough,2);assert.equal(l.thresholdYear,2);
}
assert(!applicability('grid','India','Sodium-ion').some(r=>r.key==='lithium'||r.key==='ess'));
assert(applicability('grid','India','LFP').some(r=>r.key==='grid'));
assert(applicability('residential','US/Canada','NMC').some(r=>r.key==='ulfire'));
assert(applicability('grid','India','LFP').every(r=>r.state==='Evidence required'));
for(const k of Object.keys(METHODS))assert(methodRows(k).length>=3);
 // Independent Python Decimal reference arithmetic, not SAM.
const check=spawnSync('python',['-c',`from decimal import Decimal as D
import json
dc=D(408)/(D('.90')*D('.95')*D('.80')*D('.90'))
pcs=D(102)/(D('.98')*D('.90'))
cash=D(4380)*1000*(D(5)-D(2))
print(json.dumps([float(dc),float(pcs),float(cash),float(cash-D(10000000))]))`],{encoding:'utf8'});assert.equal(check.status,0,check.stderr);const [dc,pcs,cash,npv]=JSON.parse(check.stdout);near(dc,advanced.dcMwh);near(pcs,advanced.pcsNameplateMw);near(cash,r.rows[0].cash);near(npv,r.npv);
console.log('Assurance checks passed: sizing and modular ratings; daily feasibility; fixed SECI source values; hourly limits, energy balance, degradation, no free energy; all three OEM curve modes, no extrapolation; evidence matrix and independent Python Decimal benchmark.');
