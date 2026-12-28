'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {BatteryCharging,ShoppingCart,X,Info,Layers,ExternalLink,Battery,Box,PlugZap,CarFront,Bookmark,Building2,MapPin,Truck,Wallet,CameraOff,ArrowRight} from 'lucide-react';
import {ShareLinks} from './OrganicGrowth';
import raw from '../data/reference-products.json';
import mediaRaw from '../data/product-media.json';
import {validIndianPin,estimateMonthlyPayment,buyerEnquiryUrl,toggleComparison,comparisonLabel} from '../data/marketplace-commerce.mjs';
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
type Media={asset:string;sourcePage:string;imageUrl:string;kind:string;label:string};
const media=mediaRaw as Record<string,Media>;
const inr=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:Number.isInteger(n)?0:2}).format(n);
export const priceText=(p:ReferenceProduct)=>p.priceMin===null||p.priceMax===null?'Price on request':(p.priceMin===p.priceMax?inr(p.priceMin):inr(p.priceMin)+' – '+inr(p.priceMax))+' / '+p.priceUnit;
const specDisclaimer='Public source specifications and third-party asking prices are not independently verified or final Fluxera offers. Confirm exact configuration, stock, taxes, warranty, compliance and commercial terms with the supplier. Images may show a representative variant.';
function listingSpecs(p:PublishedProduct){return [{label:'Category',value:p.category},{label:'Location',value:p.location},...Object.entries({Chemistry:p.meta.chemistry,Capacity:p.meta.capacity,Power:p.meta.power,Warranty:p.meta.warranty,'Technical specifications':p.meta.specs}).filter(([,v])=>!!v).map(([label,value])=>({label,value}))].filter(s=>!!s.value)}
const specs=(e:Entry)=>e.kind==='source'?e.product.specs:listingSpecs(e.product);
const price=(e:Entry)=>e.kind==='source'?priceText(e.product):'Price on request';
const quote=(e:Entry,pin='',finance=false)=>buyerEnquiryUrl(e.id,e.title,e.kind,pin,finance);
function ReferenceDialog({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close()}},[]);
 return <dialog ref={ref} className="reference-dialog market-detail-dialog" aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===ref.current)onClose()}}>
 <div className="reference-dialog-inner"><div className="commercial-head"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={22}/></button></div>{children}</div></dialog>;
}
function ProductImage({entry,large=false}:{entry:Entry;large?:boolean}){
 const p=entry.product,m=entry.kind==='source'?media[entry.id]:undefined;
 const original=entry.kind==='published'&&entry.product.meta.image_url?.startsWith('https://')?entry.product.meta.image_url:m?.asset;
 const [failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false);useEffect(()=>{setFailed(false);setLoaded(false)},[entry.id,original]);
 const name=entry.kind==='source'?entry.product.brand:entry.product.organisation;
 if(original&&!failed)return <div className={'market-product-visual '+(large?'large':'')}><img src={original} alt={entry.title+' — '+(m?.label||'supplier-provided listing photo')} loading={large?'eager':'lazy'} decoding="async" referrerPolicy="no-referrer" onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)}/>{!loaded&&<span className="market-photo-loading">Loading product image…</span>}<span className="market-media-caption">{m?.label||'Supplier-provided listing image'}</span></div>;
 const Icon=entry.group==='EV battery packs'?CarFront:entry.group==='BESS & stationary storage'?Box:entry.group.includes('BMS')||entry.group.includes('PCS')||entry.group.includes('control')||entry.group.includes('switchgear')?PlugZap:Battery;
 return <div className={'market-product-visual market-photo-pending '+(large?'large':'')} aria-label={entry.title+' — exact product photo unavailable'}><Icon size={58} strokeWidth={1.2} aria-hidden="true"/><strong>{name}</strong><span><CameraOff size={13}/> Exact product photo pending</span></div>;
}
function Evidence({entry,full=false}:{entry:Entry;full?:boolean}){
 if(entry.kind==='published')return <div className="market-price"><span>Supplier quotation required</span><strong>Price on request</strong>{full&&<small>{entry.product.verified?'Verified listing':'Supplier details not independently verified'}. Confirm availability, warranty and delivery before ordering.</small>}</div>;
 const p=entry.product;
 return <div className="market-price"><span>{p.priceMin===null?'Supplier quotation required':p.priceBasis==='Equipment budget indication'?'Equipment budget indication':'Third-party listed price'}</span><strong>{priceText(p)}</strong><small>{p.priceMin===null?'No verified public Indian price':'Reference only · not a Fluxera offer'}</small>{full&&<><small>{p.sourceName} · Source reviewed {new Date(p.priceCheckedOn+'T00:00:00Z').toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'})}</small><div className="catalogue-source-links"><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Product source <ExternalLink size={13}/></a>{p.priceUrl!==p.sourceUrl&&<a href={p.priceUrl} target="_blank" rel="noopener noreferrer">Price source <ExternalLink size={13}/></a>}</div><p className="muted">{p.priceNote}</p></>}</div>;
}
function CommerceSummary({entry,onDetail}:{entry:Entry;onDetail:(tab:'finance'|'delivery')=>void}){return <div className="market-commercial-summary"><button type="button" onClick={()=>onDetail('finance')}><Wallet size={17}/><span><strong>EMI / finance</strong><small>Not confirmed · {entry.kind==='source'&&entry.product.priceMin!==null?'Estimate EMI':'Enquire'}</small></span></button><button type="button" onClick={()=>onDetail('delivery')}><Truck size={17}/><span><strong>Delivery</strong><small>Check by PIN code</small></span></button></div>}
function FinancePanel({entry,pin}:{entry:Entry;pin:string}){
 const reference=entry.kind==='source'?entry.product.priceMin:null;
 const [amount,setAmount]=useState(reference===null?'':String(reference)),[down,setDown]=useState('0'),[apr,setApr]=useState(''),[months,setMonths]=useState('12');
 const result=amount.trim()&&down.trim()&&apr.trim()?estimateMonthlyPayment(Number(amount),Number(down),Number(apr),Number(months)):null;
 return <section className="market-detail-section" aria-label="Financing estimate"><h3><Wallet size={20}/> EMI &amp; financing</h3><p className="muted">Financing availability is not confirmed. Estimate a fixed-rate reducing-balance monthly payment using your own assumptions.</p>
 <div className="market-finance-fields"><label className="field"><span>Purchase amount (₹)</span><input type="number" min="1" max="10000000000" step="0.01" value={amount} placeholder="Enter quoted amount" onChange={e=>setAmount(e.target.value)}/></label><label className="field"><span>Down payment (₹)</span><input type="number" min="0" step="0.01" value={down} onChange={e=>setDown(e.target.value)}/></label><label className="field"><span>Assumed annual interest (%)</span><input type="number" step=".1" min="0" max="60" value={apr} placeholder="Enter rate" onChange={e=>setApr(e.target.value)}/></label><label className="field"><span>Tenure</span><select value={months} onChange={e=>setMonths(e.target.value)}>{[3,6,9,12,18,24,36,48,60,84,120].map(n=><option value={n} key={n}>{n} months</option>)}</select></label></div>
 {reference!==null&&<small className="muted">Initial amount is the published lower per-{entry.kind==='source'?entry.product.priceUnit:'unit'} reference; replace it with the total quoted purchase amount.</small>}
 {result?<div className="market-emi-result" aria-live="polite"><span>Illustrative monthly payment</span><strong>{inr(result.monthly)} <small>/ month</small></strong><span>Estimated interest {inr(result.interest)} · Total incl. down payment {inr(result.total)}</span></div>:<p className="muted" role="status">{amount&&apr?'Enter a valid amount, down payment within the purchase amount, rate (0–60%), and tenure.':'Enter the purchase amount and assumed interest rate to calculate.'}</p>}
 <small className="muted">Not a loan offer. Equal monthly instalments; fees, taxes, lender rounding and eligibility excluded.</small><a className="btn outline" href={quote(entry,pin,true)}>Enquire about financing</a></section>;
}
function DeliveryPanel({entry,pin,onPin}:{entry:Entry;pin:string;onPin:(v:string)=>void}){
 const [attempted,setAttempted]=useState(false);
 return <section className="market-detail-section" aria-label="Delivery enquiry"><h3><Truck size={20}/> Delivery &amp; installation</h3><p className="muted">Stock, delivery charges, lead time and installation depend on supplier location and shipping requirements.</p><form className="market-pin-form" onSubmit={e=>{e.preventDefault();setAttempted(true)}}><label className="field"><span>Indian delivery PIN code</span><input inputMode="numeric" autoComplete="postal-code" maxLength={6} pattern="[1-9][0-9]{5}" value={pin} onChange={e=>{onPin(e.target.value.replace(/\D/g,'').slice(0,6));setAttempted(false)}} placeholder="6-digit PIN" required/></label><button className="btn outline" type="submit">Use PIN code</button></form>{attempted&&validIndianPin(pin)&&<p className="market-pin-status" role="status">PIN {pin} added to your enquiry. Delivery coverage, fees and timing still require supplier confirmation.</p>}<a className="btn primary" href={quote(entry,pin)}>{validIndianPin(pin)?'Request quote to PIN '+pin:'Request delivery quote'}</a></section>;
}
function ProductDetail({entry,initialTab,onClose}:{entry:Entry;initialTab:'specs'|'finance'|'delivery';onClose:()=>void}){
 const [tab,setTab]=useState(initialTab),[pin,setPin]=useState('');
 const m=entry.kind==='source'?media[entry.id]:undefined;
 return <ReferenceDialog title={entry.title} onClose={onClose}><div className="reference-detail-grid market-detail-grid"><div><ProductImage entry={entry} large/>{m&&<p className="market-image-credit"><a href={m.sourcePage} target="_blank" rel="noopener noreferrer">Image source <ExternalLink size={13}/></a> · {m.label}. Confirm exact supplied configuration.</p>}<Evidence entry={entry} full/><a className="btn primary market-detail-quote" href={quote(entry,pin)}><ShoppingCart size={18}/> Request a quote</a></div><div className="stack"><div className="market-detail-tabs" role="group" aria-label="Product information">{([['specs','Specifications'],['finance','EMI / finance'],['delivery','Delivery']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>{tab==='specs'?<section className="market-detail-section"><p>{entry.product.summary}</p><dl className="reference-spec-full">{specs(entry).map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>{entry.kind==='published'&&entry.product.body&&<p>{entry.product.body}</p>}<p className="muted">{specDisclaimer}</p></section>:tab==='finance'?<FinancePanel entry={entry} pin={pin}/>:<DeliveryPanel entry={entry} pin={pin} onPin={setPin}/>}<ShareLinks path={'/marketplace/?q='+encodeURIComponent(entry.id)} title={entry.title}/></div></div></ReferenceDialog>;
}
export function ReferenceMarketplace({query,category,location,sort,published=[],publishedLoading=false,publishedError='',onRetry,onOpen,onSave,saved}:{query:string;category:string;location:string;sort:string;published?:PublishedProduct[];publishedLoading?:boolean;publishedError?:string;onRetry?:()=>void;onOpen?:(p:PublishedProduct)=>void;onSave?:(p:PublishedProduct)=>void;saved?:Set<string>}){
 const [replaced,setReplaced]=useState<string[]>([]),[error,setError]=useState(''),[group,setGroup]=useState(''),[detail,setDetail]=useState<{entry:Entry;tab:'specs'|'finance'|'delivery'}|null>(null),[selected,setSelected]=useState<Entry[]>([]),[comparing,setComparing]=useState(false),[visibleLimit,setVisibleLimit]=useState(12);
 async function refresh(){setError('');try{const r=await fetch('/api/marketplace-reference-visibility',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(!Array.isArray(d.replaced))throw Error();setReplaced(d.replaced.filter((x:unknown)=>typeof x==='string'))}catch{setError('Could not check published catalogue updates. Please retry.')}}
 useEffect(()=>{void refresh()},[]);
 useEffect(()=>{setGroup('')},[category]);
 useEffect(()=>{setVisibleLimit(12)},[query,category,location,sort,group]);
 const live=published.filter(p=>p.kind==='marketplace'&&p.status==='published');
 const mapped=live.filter(p=>!p.demo).map(p=>p.meta.reference_id).filter(Boolean);
 const active=useMemo(()=>referenceProducts.filter(p=>p.active&&!replaced.includes(p.id)&&!mapped.includes(p.id)),[replaced,mapped.join('|')]);
 const visible=mergeCatalogue(filterReferences(active,query,category,location,'',sort),live,referenceProducts,'',sort) as Entry[];
 const groups=Array.from(new Set([...sourceGroups,...visible.map(p=>p.group)]));
 const filtered=visible.filter(p=>!group||p.group===group);
 const picked=selected.filter(p=>p.kind!=='source'||active.some(a=>a.id===p.id));
 const compareLabels=Array.from(new Set(picked.flatMap(p=>specs(p).map(x=>comparisonLabel(x.label)))));
 const select=(entry:Entry)=>setSelected(old=>toggleComparison(old.filter(x=>x.kind!=='source'||active.some(a=>a.id===x.id)),entry) as Entry[]);
 function compareCheck(p:Entry){return <label className="compare-check reference-compare"><input type="checkbox" checked={picked.some(x=>x.id===p.id)} disabled={picked.length>=3&&!picked.some(x=>x.id===p.id)} onChange={()=>select(p)}/> Compare</label>}
 function open(entry:Entry,tab:'specs'|'finance'|'delivery'='specs'){setDetail({entry,tab})}
 return <section id="reference-catalogue" className="reference-marketplace" aria-labelledby="reference-title">
 <div className="reference-heading"><div><h2 id="reference-title">Explore products</h2><p>Find equipment, compare technical specifications and request a supplier quotation.</p></div></div>
 <p className="market-catalogue-note"><Info size={16}/> Public prices are reference indications, not offers or confirmed stock. Finance and delivery terms are confirmed by enquiry.</p>
 {location&&<p className="muted">Source products are not confirmed in {location}; request delivery details.</p>}
 {publishedError&&<div className="form-error" role="alert">{publishedError} {onRetry&&<button className="text-link" onClick={onRetry}>Retry supplier listings</button>}</div>}
 {error&&<div className="form-error" role="alert">{error} <button className="text-link" onClick={refresh}>Retry</button></div>}
 <div className="reference-tools market-results-toolbar"><p><strong>{filtered.length}</strong> {filtered.length===1?'product':'products'}{filtered.length>visibleLimit?' · Showing '+visibleLimit:''}{publishedLoading?' · Loading supplier listings…':''}</p><label className="field market-group-filter"><span>Product type</span><select value={group} onChange={e=>setGroup(e.target.value)} aria-label="Product type"><option value="">All product types</option>{groups.map(g=><option key={g} value={g}>{groupLabel(g)} ({visible.filter(p=>p.group===g).length})</option>)}</select></label></div>
 {filtered.length?<div className="reference-product-grid">{filtered.slice(0,visibleLimit).map(entry=><article className="reference-product-card market-product-tile" key={entry.kind+'-'+entry.id}>
 <button type="button" className="reference-image-button" aria-label={'View specifications: '+entry.title} onClick={()=>open(entry)}><ProductImage entry={entry}/></button>
 <div className="reference-product-content"><div className="reference-product-meta"><span className="market-product-origin">{entry.kind==='source'?entry.product.brand:entry.product.organisation}</span>{entry.kind==='published'&&onSave&&<button className="icon-button" aria-label={saved?.has(entry.id)?'Remove saved item':'Save item'} onClick={()=>onSave(entry.product)}><Bookmark size={17} fill={saved?.has(entry.id)?'currentColor':'none'}/></button>}</div>
 <button type="button" className="reference-product-title" onClick={()=>open(entry)}>{entry.title}</button>
 <span className="market-listing-status">{entry.kind==='source'?'Source-linked '+(entry.product.sourceKind?.includes('family')?'family':'model'):entry.product.demo?'Test listing':entry.product.verified?'Verified listing':'Published supplier listing · not independently verified'}</span>
 {entry.kind==='published'&&<div className="catalogue-listing-location"><MapPin size={14}/>{entry.product.location}</div>}
 <Evidence entry={entry}/>
 <dl className="reference-spec-preview">{specs(entry).slice(0,4).map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
 <CommerceSummary entry={entry} onDetail={tab=>open(entry,tab)}/>
 <div className="reference-card-actions"><button type="button" className="btn outline" onClick={()=>open(entry)}>View details</button><a className="btn primary" href={quote(entry)}>Request quote</a></div>
 <div className="market-card-bottom">{compareCheck(entry)}{entry.kind==='published'&&onOpen&&<button className="text-link" onClick={()=>onOpen(entry.product)}>Listing record</button>}</div></div></article>)}</div>:<div className="empty reference-empty"><BatteryCharging size={28}/><h3>No products match these filters.</h3><p>Try a different category or keyword, or submit a general buying request.</p>{group&&<button className="btn outline" onClick={()=>setGroup('')}>See all product types</button>}</div>}
 {filtered.length>visibleLimit&&<div className="catalogue-pagination"><button type="button" className="btn outline" onClick={()=>setVisibleLimit(n=>n+12)}>Show more products</button><button type="button" className="btn outline" onClick={()=>setVisibleLimit(filtered.length)}>Show all {filtered.length} products</button></div>}
 {picked.length>0&&<aside className="market-compare-tray" aria-label="Comparison selection"><div className="market-compare-tray-items"><strong><Layers size={18}/> Compare {picked.length}/3</strong><div>{picked.map(p=><button className="market-selection-chip" key={p.id} type="button" aria-label={'Remove '+p.title+' from comparison'} onClick={()=>select(p)}><span>{p.title}</span><X size={14}/></button>)}</div></div><div className="market-tray-actions"><button type="button" className="text-link" onClick={()=>setSelected([])}>Clear</button><button type="button" className="btn primary" disabled={picked.length<2} onClick={()=>setComparing(true)}>Compare products</button></div></aside>}
 {detail&&<ProductDetail key={detail.entry.id+'-'+detail.tab} entry={detail.entry} initialTab={detail.tab} onClose={()=>setDetail(null)}/>}
 {comparing&&<ReferenceDialog title="Compare products" onClose={()=>setComparing(false)}><p className="muted">{picked.length<2?'Select at least two active items.':new Set(picked.map(p=>p.group)).size>1?'Different product types may not be directly comparable. Compare only equivalent ratings and units.':'Compare source-listed technical ratings, then confirm exact specifications and commercial terms.'}</p><div className="table-wrap reference-compare-table"><table><thead><tr><th scope="col">Product</th>{picked.map(p=><th scope="col" key={p.id}><ProductImage entry={p}/><strong>{p.title}</strong></th>)}</tr></thead><tbody><tr><th scope="row">Price indication</th>{picked.map(p=><td key={p.id}><strong>{price(p)}</strong><small className="market-compare-note">Not a final quote</small></td>)}</tr>{compareLabels.map(label=><tr key={label}><th scope="row">{label}</th>{picked.map(p=><td key={p.id}>{specs(p).filter(s=>comparisonLabel(s.label)===label).map(s=>s.value).join(' / ')||'Not supplied'}</td>)}</tr>)}<tr><th scope="row">EMI availability</th>{picked.map(p=><td key={p.id}>Not confirmed <a className="text-link" href={quote(p,'',true)}>Enquire</a></td>)}</tr><tr><th scope="row">Delivery</th>{picked.map(p=><td key={p.id}>By supplier quotation</td>)}</tr><tr><th scope="row">Availability &amp; warranty</th>{picked.map(p=><td key={p.id}>Confirm with supplier</td>)}</tr><tr><th scope="row">Next step</th>{picked.map(p=><td key={p.id}><a className="btn primary" href={quote(p)}>Request quote</a></td>)}</tr></tbody></table></div><p className="muted">{specDisclaimer}</p></ReferenceDialog>}
 </section>
}
