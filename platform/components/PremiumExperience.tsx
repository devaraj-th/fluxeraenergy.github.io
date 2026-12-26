'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {BatteryCharging,Calculator,FileSearch,ChartNoAxesCombined,ShieldCheck,Search,BookOpen,ShoppingCart,FolderOpen,Layers,CalendarDays,ChevronDown,Recycle,Building2,FileText} from 'lucide-react';
import {STARTER_SCENARIO,validateSizing,readProjectList,LOCAL_PROJECTS_KEY,PROJECT_HANDOFF_KEY,tenderDashboard} from '../data/command-workspace.mjs';
import {tenderState} from '../data/content-quality.mjs';

type Sizing=Record<string,string>;
type SavedProject={id:string;savedAt:string;values:Sizing};
type PublicItem={id:string;kind:string;title:string;category:string;organisation:string;summary:string;status:string;verified:boolean;demo:boolean;meta:Record<string,string>};
const number=(v:number)=>v.toLocaleString('en-IN',{maximumFractionDigits:2});
const navigation=[
 {title:'Home',href:'/',sections:['home']},
 {title:'Marketplace',href:'/marketplace/',sections:['marketplace','business','home-energy']},
 {title:'Intelligence',href:'/intelligence/',sections:['intelligence','tenders','research','news','tender-monitor','resources']},
 {title:'Engineering',href:'/tools/',sections:['tools','decision-center','bess-calculator','bess-financial-calculator','battery-life-cycle','tender-eligibility','prebid-review','bid-evaluation','battery-pack-calculator','recycling-value-calculator']},
 {title:'Recycling',href:'/recycling/',sections:['recycling']},
 {title:'Companies',href:'/companies/',sections:['companies']}
];
export function PremiumNav({section,mobile,onNavigate}:{section:string;mobile:boolean;onNavigate:()=>void}){
 return <nav id="primary-navigation" className={'navlinks premium-nav discovery-nav '+(mobile?'open':'')} aria-label="Primary navigation">{navigation.map(item=><Link key={item.href} href={item.href} className={item.sections.includes(section)?'active':''} aria-current={item.href===(section==='home'?'/':'/'+section+'/')?'page':undefined} onClick={onNavigate}>{item.title}</Link>)}</nav>
}
export function DemoModel(){
 const [mw,setMw]=useState(STARTER_SCENARIO.mw),[hours,setHours]=useState(STARTER_SCENARIO.hours),[error,setError]=useState('');
 let result:ReturnType<typeof validateSizing>['result']|null=null;
 try{result=validateSizing({...STARTER_SCENARIO,mw,hours}).result}catch{}
 function start(){try{const {values}=validateSizing({...STARTER_SCENARIO,mw,hours});sessionStorage.setItem(PROJECT_HANDOFF_KEY,JSON.stringify(values));location.assign('/decision-center/')}catch{setError('Check the inputs or open the Command Center directly.')} }
 return <div className="hero-product">
  <div className="hero-product-top"><div><BatteryCharging size={19}/> <strong>BESS project preview</strong></div><span>Interactive example</span></div>
  <div className="hero-product-photo"><div><h2>Preliminary BESS sizing</h2></div><small>Illustrative installation</small></div>
  <div className="hero-product-body"><div className="hero-preview-inputs"><label>Discharge power (MW)<input aria-label="Example discharge power (MW)" type="number" min=".001" max="10000" step=".001" value={mw} onChange={e=>setMw(e.target.value)}/></label><label>Duration (hours)<input aria-label="Example duration (hours)" type="number" min=".1" max="24" step=".1" value={hours} onChange={e=>setHours(e.target.value)}/></label></div>
  <div className="hero-preview-results" aria-live="polite"><div><small>AC energy delivered</small><strong>{result?number(result.acMwh):'—'} <small>MWh</small></strong></div><div><small>Preliminary DC capacity</small><strong>{result?number(result.dcMwh):'—'} <small>MWh</small></strong></div></div>
  {result&&<CapacityGraphic ac={result.acMwh} dc={result.dcMwh} dark/>}
  <p className="hero-example-note">Example only: 90% usable SOC · 95% discharge efficiency · 80% end-of-life retention · 5% contingency. Edit all six assumptions in the Command Center.</p>
  {error&&<p role="alert">{error} <Link href="/decision-center/">Open Command Center</Link></p>}<button className="btn lime" type="button" disabled={!result} onClick={start}>Continue with these assumptions</button></div>
 </div>
}
export function CapacityGraphic({ac,dc,dark=false}:{ac:number;dc:number;dark?:boolean}){
 const max=Math.max(ac,dc,1);
 return <figure className={'capacity-graphic '+(dark?'dark':'')} aria-label={'AC delivered '+number(ac)+' MWh; nominal DC capacity '+number(dc)+' MWh'}><div className="capacity-row"><span>AC delivery</span><div><i style={{width:100*ac/max+'%'}}/></div></div><div className="capacity-row"><span>Nominal DC</span><div><i style={{width:100*dc/max+'%'}}/></div></div></figure>
}
export function IntelligenceDashboard({section,records,loading,error,onTenderFilter}:{section:string;records:PublicItem[];loading:boolean;error:string;onTenderFilter:(v:string)=>void}){
 const list=records.filter(r=>r.status==='published'&&r.verified&&!r.demo&&r.kind===section);
 const groups=Object.entries(list.reduce<Record<string,number>>((res,r)=>{res[r.category]=(res[r.category]||0)+1;return res},{})).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const stats=tenderDashboard(records,tenderState);
 return <section className="container intelligence-dashboard" aria-label={section==='tenders'?'Tender intelligence dashboard':'Research intelligence dashboard'}><div className="premium-section-heading"><div><h2>{section==='tenders'?'Opportunity intelligence':'Research intelligence'}</h2><p>Based on the reviewed records returned by your current filters.</p></div><a className="text-link" href={'#intelligence-results'}>View records</a></div>
 {loading?<p className="loading" role="status">Loading reviewed publications…</p>:error?<p className="form-error" role="status">Publication data could not be loaded.</p>:<div className="intelligence-layout"><div className="intel-metrics">{section==='tenders'?<>{[['Reviewed tenders',stats.total,'all'],['Deadline upcoming / today',stats.upcoming,'upcoming'],['Deadline elapsed',stats.elapsed,'elapsed'],['Deadline unknown',stats.unknown,'unknown']].map(([label,val,key])=><button type="button" className="intel-metric" key={key} onClick={()=>{onTenderFilter(String(key));document.getElementById('intelligence-results')?.scrollIntoView({block:'start'})}}><CalendarDays size={19}/><strong>{val}</strong><span>{label}</span></button>)}</>:<><div className="intel-metric"><BookOpen size={21}/><strong>{list.length}</strong><span>Reviewed research records</span></div><div className="intel-metric"><Layers size={21}/><strong>{new Set(list.map(r=>r.category)).size}</strong><span>Research categories</span></div></>}</div><article className="intel-breakdown"><h3>Topic coverage</h3>{groups.length?groups.map(([name,count])=><div key={name} className="intel-bar"><div><span>{name}</span><strong>{count}</strong></div><div className="intel-track"><i style={{width:100*count/list.length+'%'}}/></div></div>):<p className="muted">No reviewed records returned.</p>}<p className="muted">{section==='tenders'?'Published dates are not confirmation of current tender status. Check the issuer before bidding.':'Counts describe published Fluxera records, not industry-wide market share.'}</p></article></div>}
 </section>
}
export function WorkflowRail(){return <section className="workflow-rail" aria-label="Connected engineering tools"><Link href="/battery-life-cycle/"><BatteryCharging size={21}/><span><strong>Battery lifecycle</strong><small>Assess cycling & retention</small></span></Link><Link href="/bess-financial-calculator/"><ChartNoAxesCombined size={21}/><span><strong>Project economics</strong><small>Detailed financial inputs</small></span></Link><Link href="/tender-eligibility/"><FileSearch size={21}/><span><strong>Tender eligibility</strong><small>Screen qualification gaps</small></span></Link><Link href="/prebid-review/"><FileText size={21}/><span><strong>Pre-bid intelligence</strong><small>Gold / Diamond</small></span></Link><Link href="/bid-evaluation/"><Layers size={21}/><span><strong>Bid evaluation</strong><small>Gold / Diamond</small></span></Link><Link href="/marketplace/#reference-catalogue"><ShoppingCart size={21}/><span><strong>Source equipment</strong><small>Real models & RFQs</small></span></Link></section>}
export function saveSizingLocally(values:Sizing){
 const {values:clean}=validateSizing(values);const records=readProjectList(localStorage.getItem(LOCAL_PROJECTS_KEY));
 const same=records.find((x:SavedProject)=>JSON.stringify(x.values)===JSON.stringify(clean));
 const next=[{id:same?.id||crypto.randomUUID(),savedAt:new Date().toISOString(),values:clean},...records.filter((r:SavedProject)=>r.id!==same?.id)].slice(0,20);
 localStorage.setItem(LOCAL_PROJECTS_KEY,JSON.stringify(next));
}
export function LocalProjects(){
 const [projects,setProjects]=useState<SavedProject[]>([]),[message,setMessage]=useState('');
 useEffect(()=>{try{setProjects(readProjectList(localStorage.getItem(LOCAL_PROJECTS_KEY)))}catch{setMessage('Device storage is unavailable.')}},[]);
 function remove(id:string){try{const next=readProjectList(localStorage.getItem(LOCAL_PROJECTS_KEY)).filter((r:SavedProject)=>r.id!==id);localStorage.setItem(LOCAL_PROJECTS_KEY,JSON.stringify(next));setProjects(next);setMessage('Sizing draft removed from this browser.')}catch{setMessage('Could not remove the draft. Clear site storage to remove it.')}}
 function resume(values:Sizing){try{sessionStorage.setItem(PROJECT_HANDOFF_KEY,JSON.stringify(values));location.assign('/decision-center/')}catch{setMessage('Could not resume; open the Command Center to enter assumptions.')}}
 return <section className="commercial-card workspace-projects"><div className="premium-section-heading"><div><h2><FolderOpen size={23}/> Project sizing drafts</h2><p>Explicitly saved on this device only. No account sync, rates, quotations, contacts or finance inputs are stored here. Anyone with access to this browser may see them.</p></div><Link className="btn primary" href="/decision-center/">New project</Link></div>{projects.length?<div className="local-project-grid">{projects.map(p=>{const {result}=validateSizing(p.values);return <article className="local-project" key={p.id}><small>{new Date(p.savedAt).toLocaleDateString('en-IN')}</small><h3>{number(result.mw)} MW / {number(result.acMwh)} MWh</h3><p>Preliminary DC {number(result.dcMwh)} MWh</p><CapacityGraphic ac={result.acMwh} dc={result.dcMwh}/><div className="market-entry-actions"><button className="btn outline" type="button" onClick={()=>resume(p.values)}>Resume sizing</button><button className="text-link" type="button" onClick={()=>remove(p.id)}>Remove</button></div></article>})}</div>:<p className="muted">No sizing drafts saved yet. Calculate a project in the Command Center and choose Save sizing on this device.</p>}{message&&<p role="status">{message}</p>}</section>
}
