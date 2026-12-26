import assert from 'node:assert/strict';
import {evaluateRelease,modules} from '../data/release-gates.mjs';
assert.equal(new Set(modules.map(m=>m.id)).size,modules.length);
for(const m of modules){assert.equal(m.checks.length,10);assert.equal(new Set(m.checks.map(c=>c.id)).size,10)}
let result=evaluateRelease();assert.equal(result.ready,false);assert.equal(result.lowestEvidenceCount,0);
const green=Object.fromEntries(modules.flatMap(m=>m.checks.flatMap(c=>c.suites)).map(s=>[s,'pass']));
result=evaluateRelease({suiteResults:green});
assert.equal(result.ready,false);assert(result.assessments.every(m=>!m.ready&&m.mandatoryOpen>0));
assert(result.assessments.every(m=>m.checks.some(c=>c.state==='external-unverified')));
assert.equal(evaluateRelease({suiteResults:{...green,check:'fail'}}).assessments[0].checks[0].state,'failed');
console.log('Strict readiness invariant passed: every module has 10 checks, a missing critical gate blocks readiness, and green fixture tests cannot impersonate external evidence.');
const asOf='2026-12-25';
const external=Object.fromEntries(modules.flatMap(m=>m.checks.filter(c=>!c.suites.length).map(c=>[m.id+':'+c.id,{decision:'pass',reviewer:'Fixture reviewer only',approver:'Fixture approver only',reference:'LOCAL-FIXTURE-ONLY',scope:'Unit test of gate logic; never commercial evidence',reviewedOn:asOf,expiresOn:'2026-12-26'}])));
assert.equal(evaluateRelease({suiteResults:green},external,asOf).ready,true);
assert.equal(evaluateRelease({suiteResults:green},{...external,'site:uat':{...external['site:uat'],reviewer:external['site:uat'].approver}},asOf).ready,false);
assert.equal(evaluateRelease({suiteResults:green},external,'2026-12-27').ready,false);
const optional=structuredClone(external);delete optional['site:conversion'];assert.equal(evaluateRelease({suiteResults:green},optional,asOf).ready,true);
const mandatory=structuredClone(external);delete mandatory['site:uat'];assert.equal(evaluateRelease({suiteResults:green},mandatory,asOf).ready,false);
