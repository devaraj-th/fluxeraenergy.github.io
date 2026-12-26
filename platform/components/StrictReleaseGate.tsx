'use client';
import {useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {evaluateRelease} from '../data/release-gates.mjs';
import evidence from '../data/release-evidence.json';
import externalEvidence from '../data/external-release-evidence.json';
export default function StrictReleaseGate(){
 const result=evaluateRelease(evidence,externalEvidence);
 const [selected,setSelected]=useState(result.assessments[0].id);
 const active=result.assessments.find(m=>m.id===selected)||result.assessments[0];
 const stateLabel=(s:string)=>s==='fixture-pass'?'Automated fixture passed':s==='reviewed-pass'?'External evidence reviewed':s==='failed'?'Automated test failed':s==='external-unverified'?'External evidence required':'Automated evidence missing';
 return <section className="commercial-card stack" aria-labelledby="strict-release-heading">
  <div className="commercial-head"><h3 id="strict-release-heading"><ShieldCheck size={19}/> Strict 9/10 commercial release gate</h3></div>
  <p role="status"><strong>{result.ready?'Release gate passed':'Commercial approval blocked'}</strong> · {result.assessments.filter(m=>m.ready).length} of {result.assessments.length} modules meet the release standard</p>
  <p className="muted">Every module must pass at least 9 of its 10 defined checks and every mandatory check. No averaging across modules. Automated fixtures are not real customer, merchant or independent production evidence. Counts below are verified checks, not subjective commercial readiness scores.</p>
  {'generatedAt' in evidence&&typeof evidence.generatedAt==='string'&&<p className="muted">Automated evidence generated {new Date(evidence.generatedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST.</p>}
  <div className="table-wrap"><table><thead><tr><th>Module</th><th>Checks passed</th><th>Mandatory open</th><th>Release decision</th></tr></thead><tbody>{result.assessments.map(m=><tr key={m.id}><td><button className="text-link" onClick={()=>setSelected(m.id)} aria-pressed={m.id===selected}>{m.title}</button></td><td>{m.passed}/{m.total}</td><td>{m.mandatoryOpen}</td><td>{m.ready?'Pass':'Blocked'}</td></tr>)}</tbody></table></div>
  <label htmlFor="module-readiness">Review evidence requirements</label><select id="module-readiness" value={selected} onChange={e=>setSelected(e.target.value)}>{result.assessments.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select>
  <div className="table-wrap"><table><thead><tr><th>Acceptance check · {active.title}</th><th>Evidence status</th><th>Required</th></tr></thead><tbody>{active.checks.map(c=><tr key={c.id}><td>{c.label}</td><td>{stateLabel(c.state)}</td><td>{c.mandatory?'Mandatory':'Optional'}</td></tr>)}</tbody></table></div>
  <p className="muted">External evidence requires separately reviewed, date-valid documentation. The live platform can receive incremental improvements, but commercial certification cannot be issued while this gate is blocked.</p>
 </section>
}
