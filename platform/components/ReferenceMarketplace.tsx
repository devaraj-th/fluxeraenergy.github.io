'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {BatteryCharging,ShoppingCart,X,Info,Layers,ExternalLink,Battery,Box,PlugZap,CarFront,Bookmark,Building2,MapPin} from 'lucide-react';
import {ShareLinks} from './OrganicGrowth';
import raw from '../data/reference-products.json';
import {mergeCatalogue} from '../data/marketplace-catalogue.mjs';

export type ReferenceProduct={id:string;title:string;group:string;category:string;brand:string;model:string;priceMin:number|null;priceMax:number|null;priceUnit:string;priceBasis:string;sourceName:string;sourceUrl:string;priceUrl:string;priceCheckedOn:string;priceNote:string;summary:string;specs:{label:string;value:string}[];active:boolean;sourceKind?:string;imageUrl?:string;imageLabel?:string};
export const referenceProducts:ReferenceProduct[]=raw;
export const referenceCategories=Array.from(new Set(referenceProducts.map(r=>r.category)));
const sourceGroups=Array.from(new Set(referenceProducts.map(r=>r.group)));
const groupLabel=(g:string)=>g==='Lithium UPS & battery packs'?'Lithium UPS & batteries':g;
export type PublishedProduct={id:string;kind:string;title:string;category:string;location:string;organisation:string;summary:string;body:string;meta:Record<string,string>;status:string;demo:boolean;verified:boolean;owner_id?:string;updated_at?:string};
type Entry={kind:'source';id:string;title:string;group:string;date:string;product:ReferenceProduct}|{kind:'published';id:string;title:string;group:string;date:string;product:PublishedProduct};
const synonyms=(s:string)=>s.toLowerCase().normalize('NFKC').replace(/li[- ]?ion/g,'lithium').replace(/\bna[- ]?ion\b/g,'sodium ion').replace(/sodium[- ]?ion/g,'sodium ion').replace(/battery energy storage(?: systems?)?/g,'bess').replace(/batteries/g,'battery').replace(/\s+/g,' ');
export function filterReferences(products:ReferenceProduct[],query:string,category:string,location:string,group:string,sort:string){
 // Source listings have no confirmed delivery location; RFQ checks serviceable pin code.
 const terms=synonyms(query).match(/[a-z0-9.]+/g)||[];
 const filtered=products.filter(p=>{
  if(!p.active||(group&&p.group!==group))return false;
  const spec=p.specs.map(x=>x.label+' '+x.value).join(' ');
  const industrial=['Industrial PCS','Industrial BMS','EMS & site control','BESS cooling','BESS detection & safety','Transformers & switchgear','BESS electrical accessories'].includes(p.group);
  const text=synonyms([p.id,p.brand,p.model,p.title,p.group,p.category,p.summary,spec,industrial?'BESS component equipment industrial battery energy storage':''].join(' '));
  const categoryMatches=!category||p.category===category||p.group===category||(category==='LFP batteries'&&/\bLFP\b/.test(spec))||(category==='Lithium-ion batteries'&&/LFP|NMC|LTO/.test(spec))||(category==='Sodium-ion batteries'&&p.group==='Sodium-ion batteries');
  return categoryMatches&&terms.every(t=>text.includes(t));
 });
 return sort==='title'?[...filtered].sort((a,b)=>a.title.localeCompare(b.title)):filtered;
}
function buyUrl(p:ReferenceProduct){return '/marketplace/?intent=buy&reference='+encodeURIComponent(p.id)+'&product='+encodeURIComponent(p.title)+'#marketplace-onboarding'}
function ReferenceDialog({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close()}},[]);
 return <dialog ref={ref} className="reference-dialog" aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===ref.current)onClose()}}>
 <div className="reference-dialog-inner"><div className="commercial-head"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={22}/></button></div>{children}</div></dialog>;
}
function ProductImage({product}:{product:ReferenceProduct}){
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[product.id]);
 const Icon=product.group==='EV battery packs'?CarFront:product.group==='BESS & stationary storage'?Box:product.group==='BMS, EMS & power components'||product.group.startsWith('Industrial')||product.group.includes('control')||product.group.includes('switchgear')||product.group.includes('accessories')?PlugZap:Battery;
 if(product.imageUrl?.startsWith('https://')&&!failed)return <div className="source-product-photo"><img src={product.imageUrl} alt={product.title+' — manufacturer product family reference'} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/><small>{product.imageLabel||'Manufacturer product image'} · {product.brand}</small></div>;
 return <div className="catalogue-type-panel" aria-label={product.brand+' '+product.group+'; verified photo unavailable'}><Icon size={30} aria-hidden="true"/><div><strong>{product.brand}</strong><small>{product.group}</small><small>Product photo unavailable — see official source</small></div></div>
}
const inr=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:Number.isInteger(n)?0:2}).format(n);
export const priceText=(p:ReferenceProduct)=>p.priceMin===null||p.priceMax===null?'Price on request':(p.priceMin===p.priceMax?inr(p.priceMin):inr(p.priceMin)+' – '+inr(p.priceMax))+' / '+p.priceUnit;
function Evidence({product:p,full=false}:{product:ReferenceProduct;full?:boolean}){return <div className="catalogue-price"><span className="catalogue-price-label">{p.priceBasis}</span><strong>{priceText(p)}</strong><small>Source reviewed · {new Date(p.priceCheckedOn+'T00:00:00Z').toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'})}</small><small>{p.sourceName} · {p.priceMin===null?'No verified public Indian price · RFQ required':p.priceBasis==='Equipment budget indication'?'Equipment only; scope to confirm':'Not a confirmed Fluxera selling price'}</small><div className="catalogue-source-links"><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Product source <ExternalLink size={13}/></a>{p.priceUrl!==p.sourceUrl&&<a href={p.priceUrl} target="_blank" rel="noopener noreferrer">Price source <ExternalLink size={13}/></a>}</div>{full&&<p className="muted">{p.priceNote}</p>}</div>}
const specDisclaimer='Specifications and available Indian asking prices are taken from linked public listings, not independent laboratory verification. Unpriced industrial models require a supplier quote. Actual availability, price, taxes, delivery, warranty, certification and compatibility require supplier confirmation. No Fluxera stock or brand partnership is implied.';
function listingBuyUrl(p:PublishedProduct){return '/marketplace/?intent=buy&listing='+encodeURIComponent(p.id)+'&product='+encodeURIComponent(p.title)+'#marketplace-onboarding'}
function listingSpecs(p:PublishedProduct){return [{label:'Category',value:p.category},{label:'Location',value:p.location},...Object.entries({Chemistry:p.meta.chemistry,Capacity:p.meta.capacity,Power:p.meta.power,Warranty:p.meta.warranty,'Technical specifications':p.meta.specs}).filter(([,v])=>!!v).map(([label,value])=>({label,value}))].filter(s=>!!s.value)}
function listingEvidence(p:PublishedProduct){return <div className="catalogue-price"><span className="catalogue-price-label">{p.demo?'Test listing':'Supplier quotation'}</span><strong>Price on request</strong><small>{p.verified?'Verified listing':'Supplier details not independently verified'}</small><small>Confirm specifications, availability, warranty and delivery before ordering.</small></div>}
export function ReferenceMarketplace({query,category,location,sort,published=[],publishedLoading=false,publishedError='',onRetry,onOpen,onSave,saved}:{query:string;category:string;location:string;sort:string;published?:PublishedProduct[];publishedLoading?:boolean;publishedError?:string;onRetry?:()=>void;onOpen?:(p:PublishedProduct)=>void;onSave?:(p:PublishedProduct)=>void;saved?:Set<string>}){
 const [replaced,setReplaced]=useState<string[]>([]),[error,setError]=useState(''),[group,setGroup]=useState(''),[detail,setDetail]=useState<ReferenceProduct|null>(null),[selected,setSelected]=useState<string[]>([]),[comparing,setComparing]=useState(false),[visibleLimit,setVisibleLimit]=useState(12);
 async function refresh(){setError('');try{const r=await fetch('/api/marketplace-reference-visibility',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(!Array.isArray(d.replaced))throw Error();setReplaced(d.replaced.filter((x:unknown)=>typeof x==='string'))}catch{setError('Could not check published catalogue updates. Please retry.')} }
 useEffect(()=>{void refresh()},[]);
 useEffect(()=>{setGroup('')},[category]);
 useEffect(()=>{setVisibleLimit(12)},[query,category,location,sort,group]);
 const live=published.filter(p=>p.kind==='marketplace'&&p.status==='published');
 const mapped=live.filter(p=>!p.demo).map(p=>p.meta.reference_id).filter(Boolean);
 const active=useMemo(()=>referenceProducts.filter(p=>p.active&&!replaced.includes(p.id)&&!mapped.includes(p.id)),[replaced,mapped.join('|')]);
 const visible=mergeCatalogue(filterReferences(active,query,category,location,'',sort),live,referenceProducts,'',sort) as Entry[];
 const groups=Array.from(new Set([...sourceGroups,...visible.map(p=>p.group)]));
 const filtered=visible.filter(p=>!group||p.group===group);
 const picked=visible.filter(p=>selected.includes(p.id));
 const specs=(p:Entry)=>p.kind==='source'?p.product.specs:listingSpecs(p.product);
 const quote=(p:Entry)=>p.kind==='source'?buyUrl(p.product):listingBuyUrl(p.product);
 const compareLabels=Array.from(new Set(picked.flatMap(p=>specs(p).map(x=>x.label))));
 function compareCheck(p:Entry){return <label className="compare-check reference-compare"><input type="checkbox" checked={selected.includes(p.id)} disabled={picked.length>=3&&!selected.includes(p.id)} onChange={()=>setSelected(x=>x.includes(p.id)?x.filter(i=>i!==p.id):[...x.filter(i=>visible.some(v=>v.id===i)),p.id])}/> Compare specifications</label>}
 return <section id="reference-catalogue" className="reference-marketplace" aria-labelledby="reference-title">
 <div className="reference-heading"><div><h2 id="reference-title">Product catalogue</h2><p>Published supplier listings and real source-linked models, with specifications, Indian market indications where available and free quotation requests.</p></div></div>
 <div className="inline-info reference-notice"><Info size={19}/><span>Source-linked models with a published price show third-party asking prices, not offers from Fluxera. Models without a verified Indian price show Price on request. Published supplier listings require a confirmed quote. Submit a free RFQ to check availability, delivery and commercial terms; no payment is collected for a sourcing request.</span></div>
 {location&&<p className="muted">Source products are not confirmed in {location}; delivery is checked during quotation.</p>}
 {publishedError&&<div className="form-error" role="alert">{publishedError} {onRetry&&<button className="text-link" onClick={onRetry}>Retry supplier listings</button>}</div>}
 {error&&<div className="form-error" role="alert">{error} <button className="text-link" onClick={refresh}>Retry</button></div>}
 <div className="reference-categories" role="group" aria-label="Product categories"><button type="button" aria-pressed={!group} className={!group?'active':''} onClick={()=>setGroup('')}>All ({visible.length})</button>{groups.map(g=><button type="button" key={g} className={group===g?'active':''} aria-pressed={group===g} onClick={()=>setGroup(g)}>{groupLabel(g)} ({visible.filter(p=>p.group===g).length})</button>)}</div>
 <div className="reference-tools"><p><strong>{filtered.length}</strong> {filtered.length===1?'product':'products'}{filtered.length>visibleLimit?' · Showing '+visibleLimit:''}{publishedLoading?' · Loading supplier listings…':''}</p><div className="reference-compare-actions">{picked.length>0&&<><button type="button" className="text-link" onClick={()=>setSelected([])}>Clear selection</button><button type="button" className="btn outline" disabled={picked.length<2} onClick={()=>setComparing(true)}><Layers size={16}/> Compare ({picked.length}/3)</button></>}</div></div>
 {filtered.length?<div className="reference-product-grid">{filtered.slice(0,visibleLimit).map(entry=>{if(entry.kind==='published'){const p=entry.product;return <article className="reference-product-card" key={'published-'+p.id}>
 <div className="catalogue-type-panel"><Battery size={30} aria-hidden="true"/><div><strong>{p.organisation}</strong><small>{groupLabel(entry.group)}</small></div></div>
 {p.meta.image_url?.startsWith('https://')&&<img className="real-market-image" src={p.meta.image_url} alt={p.title} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/>}
 <div className="reference-product-content"><div className="reference-product-meta"><span className={'badge '+(p.demo?'neutral':p.verified?'green':'neutral')}>{p.demo?'Test listing':p.verified?'Verified listing':'Published listing'}</span>{onSave&&<button className="icon-button" aria-label={saved?.has(p.id)?'Remove saved item':'Save item'} onClick={()=>onSave(p)}><Bookmark size={17} fill={saved?.has(p.id)?'currentColor':'none'}/></button>}</div>
 <a className="reference-product-title" href={'/marketplace/entry/'+encodeURIComponent(p.id)+'/'}>{p.title}</a><p>{p.summary}</p><div className="catalogue-listing-location"><Building2 size={14}/> {p.organisation} <MapPin size={14}/> {p.location}</div>{listingEvidence(p)}
 <dl className="reference-spec-preview">{listingSpecs(p).slice(0,4).map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
 <div className="reference-card-actions">{onOpen?<button type="button" className="btn outline" onClick={()=>onOpen(p)}>View details</button>:<a className="btn outline" href={'/marketplace/entry/'+encodeURIComponent(p.id)+'/'}>View details</a>}<a className="btn primary" href={listingBuyUrl(p)}>Request quote</a></div>{compareCheck(entry)}</div></article>}
 const p=entry.product;return <article className="reference-product-card" key={'source-'+p.id}>
 <button type="button" className="reference-image-button" aria-label={'View specifications: '+p.title} onClick={()=>setDetail(p)}><ProductImage product={p}/></button>
 <div className="reference-product-content"><div className="reference-product-meta"><span className="badge neutral">{p.sourceKind?.includes("family")?"Source-linked family":"Source-linked model"}</span><span>{p.id}</span></div><button type="button" className="reference-product-title" onClick={()=>setDetail(p)}>{p.title}</button><p>{p.summary}</p><Evidence product={p}/>
 <dl className="reference-spec-preview">{p.specs.slice(0,4).map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
 <div className="reference-card-actions"><button type="button" className="btn outline" onClick={()=>setDetail(p)}>View specifications</button><a className="btn primary" href={buyUrl(p)}>Request quote</a></div>{compareCheck(entry)}</div></article>})}</div>:<div className="empty reference-empty"><BatteryCharging size={28}/><h3>No products match these filters.</h3><p>Try a different category or keyword, or submit a general buying request.</p>{group&&<button className="btn outline" onClick={()=>setGroup('')}>See all product categories</button>}</div>}
 {filtered.length>visibleLimit&&<div className="catalogue-pagination"><button type="button" className="btn outline" onClick={()=>setVisibleLimit(n=>n+12)}>Show more products</button><button type="button" className="btn outline" onClick={()=>setVisibleLimit(filtered.length)}>Show all {filtered.length} products</button></div>}
 {detail&&<ReferenceDialog title={detail.title} onClose={()=>setDetail(null)}><div className="reference-detail-grid"><div><ProductImage product={detail}/><p className="muted">Product source information · {detail.id}</p></div><div className="stack"><span className="badge neutral">Source-linked model</span><p>{detail.summary}</p><Evidence product={detail} full/><dl className="reference-spec-full">{detail.specs.map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl><p className="muted">{specDisclaimer}</p><a className="btn primary" href={buyUrl(detail)}><ShoppingCart size={18}/> Request a quote</a><ShareLinks path={'/marketplace/?q='+encodeURIComponent(detail.id)} title={detail.title}/></div></div></ReferenceDialog>}
 {comparing&&<ReferenceDialog title="Compare product specifications" onClose={()=>setComparing(false)}><p className="muted">{specDisclaimer}</p><div className="table-wrap reference-compare-table"><table><thead><tr><th>Specification</th>{picked.map(p=><th key={p.id}>{p.title}</th>)}</tr></thead><tbody><tr><th>Market indication</th>{picked.map(p=><td key={p.id}>{p.kind==='source'?<Evidence product={p.product}/>:listingEvidence(p.product)}</td>)}</tr>{compareLabels.map(label=><tr key={label}><th scope="row">{label}</th>{picked.map(p=><td key={p.id}>{specs(p).find(s=>s.label===label)?.value||'Not supplied'}</td>)}</tr>)}<tr><th>Availability</th>{picked.map(p=><td key={p.id}><a className="text-link" href={quote(p)}>Request quote</a></td>)}</tr></tbody></table></div></ReferenceDialog>}
 </section>
}
