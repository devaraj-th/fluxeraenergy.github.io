'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowRight,BatteryCharging,Building2,BookOpen,Calculator,ChartNoAxesCombined,FileSearch,House,Recycle,ShoppingCart,Sun,CarFront,PlugZap,Layers,FileText,Factory,Search,BriefcaseBusiness,ShieldCheck} from 'lucide-react';
import {referenceProducts} from './ReferenceMarketplace';
import {tenderState} from '../data/content-quality.mjs';

type RecordItem={id:string;kind:string;title:string;category:string;organisation:string;summary:string;status:string;verified:boolean;demo:boolean;meta:Record<string,string>;updated_at?:string};
const buy=(product?:string)=>'/marketplace/?intent=buy'+(product?'&product='+encodeURIComponent(product):'')+'#marketplace-onboarding';
const sell='/marketplace/?intent=sell#marketplace-onboarding';
const productLink=(title:string)=>'/marketplace/?q='+encodeURIComponent(title)+'#reference-catalogue';
const pillars=[
 {icon:ShoppingCart,title:'Marketplace',description:'Battery cells, battery packs, BESS, solar equipment and energy components.',href:'/marketplace/'},
 {icon:BookOpen,title:'Intelligence',description:'Energy tenders, news, research, projects and market intelligence.',href:'/intelligence/'},
 {icon:Recycle,title:'Circular Energy',description:'Battery recycling, second-life batteries and recovery solutions.',href:'/recycling/'}
];
const tools=[
 {icon:Calculator,title:'BESS sizing',description:'Estimate storage capacity and power requirements.',href:'/bess-calculator/'},
 {icon:ChartNoAxesCombined,title:'Project economics',description:'Model costs and project cash flows.',href:'/bess-financial-calculator/'},
 {icon:BatteryCharging,title:'Battery lifecycle',description:'Assess cycling and capacity retention.',href:'/battery-life-cycle/'},
 {icon:FileSearch,title:'Tender eligibility',description:'Screen qualification and evidence gaps.',href:'/tender-eligibility/'}
];
const businessLinks=[
 {icon:ShoppingCart,title:'Source equipment',description:'Battery cells, packs, industrial storage and components with source-linked specifications.',href:'/marketplace/'},
 {icon:Building2,title:'Find suppliers',description:'Explore the member company directory and connect with energy businesses.',href:'/companies/'},
 {icon:FileText,title:'Find tenders & projects',description:'Review procurement opportunities and original issuer notices.',href:'/tenders/'},
 {icon:Layers,title:'Plan & evaluate projects',description:'Size storage, compare quotations and prepare procurement requirements.',href:'/decision-center/'},
 {icon:BookOpen,title:'Research & reports',description:'Explore original analysis and request professional intelligence.',href:'/research/'},
 {icon:BriefcaseBusiness,title:'Manage procurement',description:'Track enquiries, saved publications, quotations and supplier activity.',href:'/workspace/'}
];
const homeLinks=[
 {icon:BatteryCharging,title:'Home batteries & backup',description:'Discover lithium battery and UPS options for your home.',href:'/marketplace/?category=Lithium%20UPS%20%26%20battery%20packs#reference-catalogue'},
 {icon:Sun,title:'Residential solar',description:'Explore compatible inverter options or tell us about your solar needs.',href:productLink('Deye SUN-5K-SG04LP1-EU')},
 {icon:CarFront,title:'EV battery packs',description:'Explore replacement battery models and confirm compatibility before ordering.',href:'/marketplace/?category=EV%20battery%20packs#reference-catalogue'},
 {icon:ShieldCheck,title:'Solar Protection',description:'Two scheduled annual maintenance visits for eligible residential solar systems.',href:'/solar-protection/'},
 {icon:Recycle,title:'Battery recycling',description:'Discover recycling services through the member directory or request help sourcing a service.',href:'/recycling/'}
];
const intelligenceLinks=[
 {icon:ChartNoAxesCombined,title:'Battery & BESS Opportunity Tracker',description:'Upcoming closing dates, equipment references and engineering intelligence in one free resource.',href:'/opportunity-tracker/'},
 {icon:FileSearch,title:'Tenders & projects',description:'Source-linked energy procurement notices, published deadlines and eligibility.',href:'/tenders/'},
 {icon:BookOpen,title:'Research & insights',description:'Engineering, economics, procurement and technology analysis.',href:'/research/'},
 {icon:FileText,title:'Energy news',description:'Original, source-linked coverage of industry developments.',href:'/news/'},
 {icon:Search,title:'Publication library',description:'Browse searchable, indexable public records and their sources.',href:'/browse/'},
 {icon:ChartNoAxesCombined,title:'Tender monitoring',description:'Explore professional tender intelligence and subscription access.',href:'/tender-monitor/'},
 {icon:BookOpen,title:'Free resources',description:'Practical buyer checklists, calculators and public research.',href:'/resources/'}
];

function Tile({item}:{item:typeof pillars[number]}){if(item.href==='/opportunity-tracker/')return <a href={item.href} className="discovery-tile"><item.icon aria-hidden="true" size={25}/><h3>{item.title}</h3><p>{item.description}</p><span className="discovery-link">Explore</span></a>;return <Link href={item.href} className="discovery-tile"><item.icon aria-hidden="true" size={25}/><h3>{item.title}</h3><p>{item.description}</p><span className="discovery-link">Explore <ArrowRight size={16} aria-hidden="true"/></span></Link>}
function SectionTitle({title,href,label}:{title:string;href?:string;label?:string}){return <div className="discovery-heading"><h2>{title}</h2>{href&&<Link href={href} className="discovery-link">{label}<ArrowRight size={16}/></Link>}</div>}
function RecordFeature({label,item,href,fallback,description}:{label:string;item?:RecordItem;href:string;fallback:string;description?:string}){
 return <article className="discovery-feature"><span className="feature-label">{label}</span><h3><Link href={item?'/'+item.kind+'/entry/'+encodeURIComponent(item.id)+'/':href}>{item?.title||fallback}</Link></h3><p>{item?item.organisation:description}</p>{item?.kind==='tenders'&&item.meta.deadline&&<small>Published deadline: {item.meta.deadline} · Confirm with issuer</small>}{item&&item.kind!=='tenders'&&<small>{item.verified?'Reviewed record':'Verification pending'}</small>}<Link className="discovery-link" href={href}>Explore more <ArrowRight size={16}/></Link></article>
}
function useVisibleReferences(){const [replaced,setReplaced]=useState<string[]|null>(null);useEffect(()=>{let active=true;fetch('/api/marketplace-reference-visibility',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(active&&Array.isArray(d?.replaced))setReplaced(d.replaced.filter((x:unknown)=>typeof x==='string'))}).catch(()=>{});return()=>{active=false}},[]);return replaced===null?[]:referenceProducts.filter(p=>p.active&&!replaced.includes(p.id))}
function FeaturedOpportunities({records,loading,error,onRetry}:{records:RecordItem[];loading:boolean;error:string;onRetry:()=>void}){
 // Homepage only presents actual public, non-demo records. No dates, projects or prices are fabricated.
 const reviewed=records.filter(r=>r.status==='published'&&!r.demo&&r.verified);
 const upcoming=reviewed.filter(r=>r.kind==='tenders'&&['future','today'].includes(tenderState(r.meta.deadline)));
 const projects=upcoming.filter(r=>/bess|storage/i.test(r.title+' '+r.category));
 const tender=upcoming[0],project=projects.find(r=>r.id!==tender?.id),research=reviewed.find(r=>r.kind==='research');
 const listed=records.find(r=>r.kind==='marketplace'&&r.status==='published'&&!r.demo);
 const sourceProduct=useVisibleReferences().find(p=>p.id==='FE-SKU-017');
 return <section className="container discovery-section" aria-labelledby="opportunity-title"><div className="discovery-heading"><h2 id="opportunity-title">Featured opportunities</h2><a className="discovery-link" href="/opportunity-tracker/">Free Opportunity Tracker <ArrowRight size={16}/></a></div>
 {loading?<p className="discovery-note" role="status">Loading current publications…</p>:error?<p className="discovery-note" role="status">Live publications could not be loaded. <button type="button" className="text-link" onClick={onRetry}>Retry</button></p>:null}
 <div className="discovery-feature-grid"><RecordFeature label="Latest tenders" item={tender} href="/tenders/" fallback="Energy tender opportunities" description="Review issuer notices and published deadlines."/>
 {!listed&&sourceProduct?<article className="discovery-feature"><span className="feature-label">Battery products</span><h3><Link href={productLink(sourceProduct.title)}>{sourceProduct.title}</Link></h3><p>{sourceProduct.summary}</p><small>Source-linked model · not confirmed stock</small><Link className="discovery-link" href="/marketplace/#reference-catalogue">Explore more <ArrowRight size={16}/></Link></article>:<RecordFeature label="Battery products" item={listed} href="/marketplace/#reference-catalogue" fallback="Battery & storage catalogue" description="Browse source-linked models and request availability and quotes."/>}
 <RecordFeature label="Energy research" item={research} href="/research/" fallback="Engineering and market research" description="Read original technical and commercial analysis."/>
 <RecordFeature label="BESS projects" item={project} href="/tenders/" fallback="Storage project opportunities" description="Explore BESS project notices, not confirmed awards."/></div></section>
}
export function DiscoveryHome({records,loading,error,canSell,demo,onRetry,onGetStarted}:{records:RecordItem[];loading:boolean;error:string;canSell:boolean;demo:boolean;onRetry:()=>void;onGetStarted:()=>void}){
 const companies=canSell?records.filter(r=>r.kind==='companies'&&r.status==='published'&&!r.demo).slice(0,3):[];
 return <div className="discovery-home">
 {demo&&<div className="container demo-banner"><span>Isolated testing release — sample records excluded from homepage features.</span></div>}
 <section className="discovery-hero"><div className="container"><div className="discovery-hero-grid"><div className="discovery-hero-copy"><p className="discovery-brand-label">FLUXERA ENERGY</p><h1>Your gateway to the energy ecosystem.</h1><p>Discover energy opportunities, source technology and make smarter energy decisions.</p></div><figure className="discovery-hero-image"><img src="/hero.jpg" alt="Illustrative utility-scale battery energy storage installation beside solar arrays" width={1536} height={1024} fetchPriority="high"/><figcaption>Illustrative energy storage installation</figcaption></figure></div>
 <div className="journey-grid"><article className="journey-card"><Building2 size={26} aria-hidden="true"/><div><h2>For Businesses</h2><p>Find battery manufacturers and BESS solutions. Explore tenders, source equipment and connect with suppliers.</p><Link className="btn primary" href="/business/">Explore Business Solutions <ArrowRight size={17}/></Link></div></article><article className="journey-card"><House size={26} aria-hidden="true"/><div><h2>For Individuals</h2><p>Discover home batteries and residential solar. Compare energy solutions and find recycling services.</p><Link className="btn outline" href="/home-energy/">Explore Home Energy <ArrowRight size={17}/></Link></div></article></div>
 </div></section>
 <section className="container discovery-section"><SectionTitle title="Explore the platform"/><div className="discovery-three">{pillars.map(item=><Tile key={item.title} item={item}/>)}</div></section>
 <FeaturedOpportunities records={records} loading={loading} error={error} onRetry={onRetry}/>
 <section className="discovery-engineering"><div className="container discovery-section"><SectionTitle title="Engineering & technology" href="/tools/" label="Explore all tools"/><div className="discovery-tools">{tools.map(item=><Tile key={item.title} item={item}/>)}</div></div></section>
 <section className="container discovery-section"><SectionTitle title="Connect with the energy ecosystem" href="/companies/" label="Company directory"/>{companies.length?<div className="discovery-three">{companies.map(item=><article key={item.id} className="discovery-feature"><span className="feature-label">{item.category}</span><h3><Link href={'/companies/entry/'+encodeURIComponent(item.id)+'/'}>{item.title}</Link></h3><p>{item.verified?'Verified listing':'Unverified listing'}</p></article>)}</div>:<div className="ecosystem-strip">{[[Factory,'Manufacturers & suppliers'],[Building2,'EPCs & integrators'],[Recycle,'Recycling providers']].map(([Icon,label])=>{const Symbol=Icon as typeof Factory;return <Link key={String(label)} href={label==='Recycling providers'?'/recycling/':'/companies/'}><Symbol size={24}/><span>{String(label)}</span><ArrowRight size={15}/></Link>})}</div>}<p className="discovery-note">{canSell?'Only published listings are shown; verify commercial terms independently.':'Company listings and recycling discovery require an eligible paid membership. No partnership or verified supplier claim is implied.'}</p></section>
 <section className="container discovery-section"><div className="discovery-conversion"><div><h2>Find the right energy solution.</h2><p>Tell us what you need. Buyer enquiries are free and non-binding.</p></div><div className="conversion-actions"><button type="button" className="btn lime" onClick={onGetStarted}>Find the right energy solution <ArrowRight size={17}/></button><Link href={sell} className="btn ghost">List your products or services <ArrowRight size={17}/></Link><small>Seller onboarding requires a paid membership.</small></div></div></section>
 </div>
}
function JourneyHeader({title,description}:{title:string;description:string}){return <section className="discovery-journey-head"><div className="container"><Link href="/" className="discovery-link">← Home</Link><h1>{title}</h1><p>{description}</p></div></section>}
function HomeSavings(){const [use,setUse]=useState('300'),[rate,setRate]=useState('8'),[offset,setOffset]=useState('100');const values=[use,rate,offset].map(Number);const valid=[use,rate,offset].every(v=>v.trim()!=='')&&values.every(v=>Number.isFinite(v)&&v>=0)&&values[2]<=values[0];const saved=valid?values[1]*values[2]:null;return <section className="discovery-section"><SectionTitle title="Estimate home energy savings"/><div className="savings-card"><div><p>Estimate the energy-charge savings from electricity you no longer buy from the grid. Enter your own bill and expected monthly self-consumption.</p><div className="savings-inputs"><label>Monthly electricity use (kWh)<input type="number" min="0" value={use} onChange={e=>setUse(e.target.value)}/></label><label>Energy charge (₹/kWh)<input type="number" min="0" step=".1" value={rate} onChange={e=>setRate(e.target.value)}/></label><label>Monthly grid units avoided (kWh)<input type="number" min="0" value={offset} onChange={e=>setOffset(e.target.value)}/></label></div></div><div className="savings-result" aria-live="polite"><small>Illustrative monthly energy-charge savings</small><strong>{saved===null?'—':saved.toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})}</strong>{!valid&&<p>Enter non-negative numbers; avoided units cannot exceed your monthly use.</p>}<p>Excludes fixed charges, taxes, system cost, battery losses and tariff changes. This is not a quotation or installer assessment.</p></div></div></section>}
export function DiscoveryJourney({section,children}:{section:string;children?:React.ReactNode}){
 const isHome=section==='home-energy',isBusiness=section==='business';
 const title=isHome?'Energy solutions for your home':isBusiness?'Energy solutions for businesses':'Energy intelligence';
 const desc=isHome?'Explore backup batteries, residential solar, electric vehicle battery options and recycling.':isBusiness?'Find technology, evaluate energy opportunities and manage sourcing in one place.':'Discover source-linked tenders, research, news and energy project opportunities.';
 const links=isHome?homeLinks:isBusiness?businessLinks:intelligenceLinks;
 const picks=useVisibleReferences().filter(p=>['FE-SKU-016','FE-SKU-017','FE-SKU-028'].includes(p.id));
 return <div className="discovery-home"><JourneyHeader title={title} description={desc}/><div className="container"><section className="discovery-section"><SectionTitle title={isHome?'What are you looking for?':isBusiness?'Choose your business task':'Explore intelligence'}/><div className="discovery-three">{links.map(item=><Tile key={item.title} item={item}/>)}</div></section>
 {isHome&&<><section className="discovery-section"><SectionTitle title="Explore home-energy equipment"/>{!picks.length&&<Link className="discovery-link" href="/marketplace/?category=Lithium%20UPS%20%26%20battery%20packs#reference-catalogue">Browse backup equipment in the current catalogue <ArrowRight size={16}/></Link>}<div className="discovery-three">{picks.map(p=><article className="discovery-feature" key={p.id}><BatteryCharging size={24}/><h3><Link href={productLink(p.title)}>{p.title}</Link></h3><p>{p.summary}</p><small>Source-linked reference · availability and suitability need confirmation</small><Link href={buy(p.title).replace('#marketplace-onboarding','&reference='+encodeURIComponent(p.id)+'#marketplace-onboarding')} className="discovery-link">Request product information <ArrowRight size={16}/></Link></article>)}</div></section><HomeSavings/><section className="discovery-section"><div className="discovery-conversion"><div><h2>Need help choosing or installing?</h2><p>Share your requirements. Fluxera can review your request; installer availability is not guaranteed.</p></div><Link className="btn lime" href={buy('Residential solar or home battery installation enquiry')}>Request guidance <ArrowRight size={17}/></Link></div></section></>}
 {isBusiness&&<section className="discovery-section"><SectionTitle title="Start a BESS project"/>{children}<div className="discovery-conversion"><div><h2>Ready to source energy equipment?</h2><p>Submit a buying requirement or explore seller onboarding.</p></div><div className="conversion-actions"><Link className="btn lime" href={buy()}>Submit buyer requirement</Link><Link className="btn ghost" href={sell}>Explore seller membership</Link></div></div></section>}
 </div></div>
}
