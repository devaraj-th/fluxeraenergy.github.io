'use client';
import {useEffect,useRef,useState,FormEvent} from 'react';
import {ShoppingCart,PackageCheck,CheckCircle2,ShieldCheck,Inbox,RefreshCw} from 'lucide-react';
import Link from 'next/link';
import {referenceProducts,priceText} from './ReferenceMarketplace';
import {enquiryPreferences} from '../data/marketplace-commerce.mjs';

type Intent='buy'|'sell';
type IntakeStatus='new'|'in_review'|'contacted'|'closed';
type Intake={id:string;intent:Intent;name:string;company:string;city:string;product:string;details:string;email:string;phone:string;consent:number;status:IntakeStatus;created_at:string;listing_id?:string|null;listing_title?:string|null;listing_status?:string|null;requested_listing_id?:string|null;requested_listing_title?:string|null;match_count?:number};
const statusLabels:Record<IntakeStatus,string>={new:'New',in_review:'In review',contacted:'Contacted',closed:'Closed'};
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const res=await fetch('/api'+path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
  const result=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(typeof result.detail==='string'?result.detail:'Unable to complete the request. Please try again.');
  return result as T;
}
export function MarketplaceQuickLinks(){
  return <section className="market-entry home-market-entry" aria-labelledby="market-home-title">
    <div><h2 id="market-home-title">Buy or sell energy products</h2><p>Buying is free and needs no account. Sellers require an active paid membership.</p></div>
    <div className="market-entry-actions">
      <Link className="btn primary" href="/marketplace/?intent=buy#marketplace-onboarding"><ShoppingCart size={19}/> I want to buy</Link>
      <Link className="btn outline" href="/marketplace/?intent=sell#marketplace-onboarding"><PackageCheck size={19}/> I want to sell</Link>
    </div>
  </section>;
}
export function MarketplaceOnboarding({demo=false,canSell=false,buyerDraft}:{demo?:boolean;canSell?:boolean;buyerDraft?:{product:string;details:string;quantity?:string}}){
  const [intent,setIntent]=useState<Intent|null>(buyerDraft?'buy':null),[initialProduct,setInitialProduct]=useState(buyerDraft?.product||''),[initialListing,setInitialListing]=useState(''),[initialReference,setInitialReference]=useState(''),[receipt,setReceipt]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [initialDelivery,setInitialDelivery]=useState(''),[initialFinance,setInitialFinance]=useState('');
  const key=useRef<string|null>(null),formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(buyerDraft)return;
    const p=new URLSearchParams(window.location.search),v=p.get('intent');
    if(v==='buy'||v==='sell'){setIntent(v);const ref=v==='buy'?referenceProducts.find(x=>x.id===p.get('reference')&&x.active):undefined;setInitialProduct(ref?ref.title:(p.get('product')||'').slice(0,200));if(v==='buy'){setInitialListing(ref?'':(p.get('listing')||'').slice(0,100));setInitialReference(ref?.id||'');const pref=enquiryPreferences(window.location.search);setInitialDelivery(pref.delivery);setInitialFinance(pref.finance)}}
  },[buyerDraft]);
  function choose(v:Intent){
    if(busy||(v===intent&&!receipt))return;
    setIntent(v);setReceipt('');setError('');key.current=null;
    setInitialProduct('');setInitialListing('');setInitialReference('');setInitialDelivery('');setInitialFinance('');
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!intent||busy||intent==='sell'&&!canSell)return;setError('');
    const values=new FormData(e.currentTarget);
    const get=(name:string)=>String(values.get(name)||'').trim();
    if(!get('email')&&!get('phone')){setError('Please enter your phone number or email address.');return}
    if(!values.get('consent')){setError('Please confirm we may contact you about this request.');return}
    const combined=(intent==='buy'?[['Quantity',get('quantity')],['Delivery preference',get('delivery')]].filter(([,v])=>v).map(([k,v])=>k+': '+v).join('\n')+'\n':'')+(intent==='sell'?[['Brand / model',get('model')],['Chemistry / technology',get('chemistry')],['Rating / capacity',get('rating')],['Datasheet / website',get('datasheet')],['Supplier product photo URL',get('photo')],['Public listing permission',get('publish')?'Yes; details subject to approval':'Not yet confirmed']].filter(([,v])=>v).map(([k,v])=>k+': '+v).join('\n')+'\n':'')+get('details');
    if(combined.length>1500){setError('Please keep all product details under 1,500 characters.');return}
    setBusy(true);
    try{
      if(!key.current)key.current=crypto.randomUUID();
      const res=await request<{id:string;status:string}>('/marketplace-intakes','POST',{id:key.current,intent,name:get('name'),company:get('company'),city:get('city'),product:get('product'),details:combined,phone:get('phone'),email:get('email'),consent:true,...(intent==='buy'&&initialListing?{listing_id:initialListing}:{}),...(intent==='buy'&&initialReference?{catalogue_id:initialReference,quantity:get('quantity')}:{})});
      if(res.status!=='received'||!res.id)throw new Error('Could not confirm receipt. Please retry.');
      setReceipt(res.id);key.current=null;
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <section id="marketplace-onboarding" className="container market-onboarding" aria-labelledby="market-entry-title">
    <div className="market-onboarding-head">
      <div><h2 id="market-entry-title">{buyerDraft?"Review and submit buyer enquiry":"Start buying or selling"}</h2><p>{buyerDraft?"Review the prepared requirement, provide your contact details and explicitly consent before submitting. No order or payment is created.":"Buyer requests are free without an account. Seller registration requires Gold, Platinum or Diamond membership. Our team will review your request."}</p></div>
      <span className="market-trust"><ShieldCheck size={20}/> Private requests</span>
    </div>
    {demo&&<p className="inline-info">Testing release: use fictional details only.</p>}
    {!buyerDraft&&<div className="market-intents" role="group" aria-label="Choose your marketplace goal">
      <button type="button" aria-pressed={intent==='buy'} disabled={busy} className={'market-intent '+(intent==='buy'?'selected':'')} onClick={()=>choose('buy')}>
        <span className="market-intent-icon"><ShoppingCart size={25}/></span>
        <span><strong>I want to buy</strong><small>Find batteries, UPS systems and energy equipment. Tell us your requirement.</small></span>
      </button>
      <button type="button" aria-pressed={intent==='sell'} disabled={busy} className={'market-intent '+(intent==='sell'?'selected':'')} onClick={()=>choose('sell')}>
        <span className="market-intent-icon"><PackageCheck size={25}/></span>
        <span><strong>I want to sell</strong><small>Paid members can register products and services for review.</small></span>
      </button>
    </div>}
    {receipt?<div className="market-success" role="status"><CheckCircle2 size={32}/><div><h3>Request received</h3><p>Your {intent==='sell'?'seller registration':'buying requirement'} is saved for review. No order or payment has been created. We will review the requirement and confirm sourcing feasibility before offering a quote.</p><small>Reference: {receipt.slice(0,8).toUpperCase()}</small><div className="market-entry-actions">{!buyerDraft&&<button className="btn outline" onClick={()=>{setIntent(null);setReceipt('');setError('');setInitialProduct('');setInitialListing('');setInitialReference('')}}>Submit another request</button>}<Link className="btn outline" href="/workspace/">Open optional workspace</Link></div></div></div>:intent==='sell'&&!canSell?<div className="commercial-card stack"><h3>Seller membership required</h3><p>Choose Gold, Platinum or Diamond to register your business and list products.</p><Link className="btn primary" href="/membership/">Compare membership plans</Link><a className="btn outline" href="/signin-with-chatgpt?return_to=%2Fmarketplace%2F%3Fintent%3Dsell%23marketplace-onboarding" target="_top">Already a member? Sign in</a></div>:intent&&
      <form key={intent+initialReference+initialListing+initialDelivery+initialFinance} ref={formRef} className="market-form stack" onSubmit={submit}>
        <div><h3>{intent==='sell'?'Register your business to sell':'Tell us what you want to buy'}</h3><p className="muted">Fields marked * are required. One contact method is sufficient.</p></div>
        {intent==='buy'&&initialReference&&<div className="inline-info">Sourcing request for <strong>{initialProduct}</strong>. Pricing: {priceText(referenceProducts.find(p=>p.id===initialReference)!)}. No stock or final quote is confirmed.</div>}{intent==='buy'&&initialListing&&<div className="inline-info"><span>Requesting a quotation for <strong>{initialProduct||'a selected listing'}</strong>.</span><button className="text-link" type="button" disabled={busy} onClick={()=>{setInitialListing('');key.current=null}}>Make general request</button></div>}
        <fieldset disabled={busy} className="market-fields">
          <label className="field"><span>Your name *</span><input name="name" autoComplete="name" required minLength={2} maxLength={100} placeholder="Your full name"/></label>
          <label className="field"><span>{intent==='sell'?'Business name *':'Company name (optional)'}</span><input name="company" autoComplete="organization" required={intent==='sell'} maxLength={180} placeholder="Company or shop name"/></label>
          <label className="field"><span>City / location *</span><input name="city" autoComplete="address-level2" required minLength={2} maxLength={100} placeholder="e.g. Tumakuru"/></label>
          <label className="field"><span>{intent==='sell'?'Products you sell *':'Product you need *'}</span><input name="product" defaultValue={initialProduct} readOnly={!!initialReference} required minLength={3} maxLength={200} placeholder="e.g. Lithium UPS, lithium-ion batteries"/></label>
          {intent==='buy'&&<><label className="field"><span>Quantity {initialReference?'*':'(optional)'}</span><input name="quantity" defaultValue={buyerDraft?.quantity||""} maxLength={80} required={!!initialReference} placeholder="e.g. 2 packs, 100 cells, 1 system"/></label><label className="field"><span>Delivery preference (optional)</span><input name="delivery" defaultValue={initialDelivery} maxLength={120} placeholder="PIN code, target date"/></label></>}<label className="field market-field-wide"><span>{intent==='sell'?'Product details (optional)':'Requirement details (optional)'}</span><textarea name="details" defaultValue={buyerDraft?.details||initialFinance} rows={buyerDraft?8:3} maxLength={intent==='sell'?700:1100} placeholder={intent==='sell'?'Brand, model, rating, stock, price or service area':'Capacity, quantity, budget, application and delivery timeline'}/></label>
          {intent==='sell'&&<details className="market-field-wide commercial-card"><summary>Optional specifications &amp; verification details</summary><div className="market-fields"><label className="field"><span>Brand / model</span><input name="model" maxLength={120}/></label><label className="field"><span>Chemistry / technology</span><input name="chemistry" maxLength={100}/></label><label className="field"><span>Voltage, power or capacity</span><input name="rating" maxLength={100}/></label><label className="field"><span>Public datasheet or business website</span><input name="datasheet" type="url" maxLength={250}/></label><label className="field"><span>Public product image URL (optional)</span><input name="photo" type="url" maxLength={300} placeholder="https://… exact model photo"/></label><label className="market-consent market-field-wide"><input type="checkbox" name="publish"/><span>I am authorised to provide these product details for listing review. My private contact details will not be published.</span></label></div></details>}
          <label className="field"><span>Phone / WhatsApp number</span><input name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="+91 98765 43210"/></label>
          <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@example.com"/></label>
          <label className="market-consent market-field-wide"><input type="checkbox" name="consent" required/><span>I agree that Fluxera may contact me about this request. My contact details will not be published or used for automatic marketing subscriptions. <Link href="/privacy/" target="_blank">Privacy &amp; data use</Link>.</span></label>
        </fieldset>
        {error&&<p className="form-error" role="alert">{error}</p>}
        <div className="market-form-footer"><button type="submit" className="btn primary" disabled={busy}>{busy?'Submitting…':intent==='sell'?'Submit seller registration':'Submit buying requirement'}</button><p>Free to register an interest. Actual transactions and publication are subject to review.</p></div>
      </form>}
    <p className="market-workspace"><Link href="/workspace/">Already registered? Open your workspace</Link> to manage your own listings and RFQs.</p>
  </section>;
}

type Publication={id:string;title:string;status:string;already_exists:boolean};
function suggestCategory(product:string){
  if(/ups/i.test(product))return 'UPS systems';
  if(/lithium|li-ion|li ion/i.test(product))return 'Lithium-ion batteries';
  if(/inverter/i.test(product))return 'Inverters';
  if(/battery|batteries/i.test(product))return 'Battery packs';
  return '';
}
const listingCategories=['UPS systems','Lithium-ion batteries','Battery cells','Battery modules','Battery packs','LFP batteries','Containerised BESS','PCS','Inverters','BMS','EMS','Battery racks','Thermal management','Fire suppression','Installation & maintenance','Other'];
function ListingApproval({item,onCancel,onPublished}:{item:Intake;onCancel:()=>void;onPublished:(publication:Publication)=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const publicTitle=item.product.slice(0,180);
  const description=('Request a quotation and current product information for '+publicTitle+' from '+item.company+'. Specifications, availability and commercial terms are subject to supplier confirmation.').slice(0,500);
  async function publish(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    const data=new FormData(e.currentTarget),get=(k:string)=>String(data.get(k)||'').trim();
    if(!data.get('publish_consent')||!data.get('review_confirmed')){setError('Confirm publication permission and the review of all public fields.');return}
    setBusy(true);setError('');
    try{
      const result=await request<Publication>('/admin/marketplace-intakes/'+encodeURIComponent(item.id)+'/publish','POST',{title:get('title'),organisation:get('organisation'),location:get('location'),category:get('category'),summary:get('summary'),body:get('body'),chemistry:get('chemistry'),capacity:get('capacity'),power:get('power'),warranty:get('warranty'),specs:get('specs'),image_url:get('image_url'),image_permission:!!data.get('image_permission'),publish_consent:true,review_confirmed:true});
      if(!result.id)throw Error('Unable to confirm publication. Check the queue before retrying.');
      onPublished(result);
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <form className="market-listing-review stack" onSubmit={publish}>
    <div><h3>Review &amp; publish listing</h3><p className="muted">Check these public details before approval. The seller's email, phone and private notes are not copied. Fluxera will review enquiries until the supplier has an owner-linked account.</p></div>
    <fieldset className="market-fields" disabled={busy}>
      <label className="field market-field-wide"><span>Public product title *</span><input name="title" defaultValue={publicTitle} minLength={3} maxLength={180} required/></label>
      <label className="field"><span>Supplier / business *</span><input name="organisation" defaultValue={item.company} required minLength={2} maxLength={180}/></label>
      <label className="field"><span>Location *</span><input name="location" defaultValue={item.city} required minLength={2} maxLength={100}/></label>
      <label className="field market-field-wide"><span>Product category *</span><input name="category" list={'listing-categories-'+item.id} defaultValue={suggestCategory(item.product)} required maxLength={100} placeholder="Choose or enter a category"/><datalist id={'listing-categories-'+item.id}>{listingCategories.map(c=><option value={c} key={c}/>)}</datalist></label>
      <label className="field market-field-wide"><span>Public summary *</span><textarea name="summary" defaultValue={description} rows={3} required minLength={10} maxLength={500}/></label>
      <label className="field market-field-wide"><span>Public product description (optional)</span><textarea name="body" rows={3} maxLength={3000} placeholder="Only add details confirmed for public publication."/></label>
      <label className="field"><span>Battery chemistry (optional)</span><input name="chemistry" maxLength={100} placeholder="e.g. LFP — only if confirmed"/></label>
      <label className="field"><span>Capacity (optional)</span><input name="capacity" maxLength={100} placeholder="e.g. 5 kWh / 100 Ah"/></label>
      <label className="field"><span>Power / voltage (optional)</span><input name="power" maxLength={100} placeholder="Actual product rating"/></label>
      <label className="field"><span>Warranty (optional)</span><input name="warranty" maxLength={200} placeholder="Confirmed supplier terms"/></label>
      <label className="field market-field-wide"><span>Other specifications (optional)</span><textarea name="specs" rows={2} maxLength={500} placeholder="Brand, model or technical specifications"/></label>
      <div className="market-publication-price market-field-wide"><strong>Pricing:</strong> Request a quotation <span className="muted">· No price or payment is activated.</span></div>
      <label className="field market-field-wide"><span>Reviewed product image URL (optional)</span><input name="image_url" type="url" maxLength={300} placeholder="https://… supplier-authorised exact model image"/></label><label className="market-consent market-field-wide"><input type="checkbox" name="image_permission"/><span>If an image is provided, I have checked its product match and permission for public use.</span></label><label className="market-consent market-field-wide"><input type="checkbox" name="publish_consent" required/><span>I have permission from the supplier to publish this business and product listing.</span></label>
      <label className="market-consent market-field-wide"><input type="checkbox" name="review_confirmed" required/><span>I have reviewed these public fields. They are accurate to the best of my knowledge and contain no private contact details or confidential information. This is not an independent verification badge.</span></label>
    </fieldset>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="market-entry-actions"><button type="submit" className="btn primary" disabled={busy}>{busy?'Publishing…':'Approve & publish listing'}</button><button type="button" className="btn outline" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form>;
}

type MatchStatus='shortlisted'|'contacted'|'quote_received'|'converted'|'declined';
const matchLabels:Record<MatchStatus,string>={shortlisted:'Shortlisted',contacted:'Supplier contacted',quote_received:'Quotation received',converted:'Converted (confirmed)',declined:'Not proceeding'};
type Candidate={id:string;title:string;organisation:string;location:string;category:string;verified:number;demo:number};
type SupplierMatch={id:string;record_id:string;title:string;organisation:string;location:string;listing_status:string;status:MatchStatus;notes:string;verified:number;demo:number;seller_intake_id?:string|null;seller_phone?:string|null;seller_email?:string|null};
type MatchData={candidates:Candidate[];matches:SupplierMatch[];requested_listing_id:string|null};
function MatchEditor({match,onSaved}:{match:SupplierMatch;onSaved:()=>void}){
  const [status,setStatus]=useState(match.status),[notes,setNotes]=useState(match.notes),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError('');setSaved(false);
    try{await request('/admin/marketplace-matches/'+encodeURIComponent(match.id),'PATCH',{status,notes});setSaved(true);onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <form className="market-match-card stack" onSubmit={save}>
    <div className="market-queue-top"><div><strong>{match.title}</strong><p>{match.organisation} · {match.location}</p><span className={'badge '+(match.demo?'neutral':match.verified?'green':'neutral')}>{match.demo?'Test record':match.verified?'Verified listing':'Unverified listing'}</span>{match.listing_status!=='published'&&<span className="badge neutral">Listing unavailable ({match.listing_status})</span>}</div>{match.listing_status==='published'&&<Link className="btn outline" href={'/marketplace/?record='+encodeURIComponent(match.record_id)} target="_blank">View listing</Link>}</div>
    {match.seller_intake_id?<div className="market-queue-contact"><span>Private seller contact: {match.seller_phone||'No phone'} · {match.seller_email||'No email'}</span><small>Use only for the consented request; confirm permission before sharing buyer details.</small></div>:<p className="muted">No linked seller registration. Confirm a contact channel and consent before outreach.</p>}
    <label className="field"><span>Match stage</span><select value={status} disabled={busy} onChange={e=>{setStatus(e.target.value as MatchStatus);setSaved(false)}}>{Object.entries(matchLabels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
    <label className="field"><span>Private quotation / follow-up notes</span><textarea rows={3} maxLength={2000} value={notes} disabled={busy} onChange={e=>{setNotes(e.target.value);setSaved(false)}} placeholder="Record confirmed quotation, date, commercial terms or next action."/></label>
    {error&&<p role="alert" className="form-error">{error}</p>}{saved&&<p className="muted" role="status">Progress saved. No message sent.</p>}
    <div><button className="btn primary" type="submit" disabled={busy||(status===match.status&&notes===match.notes)}>{busy?'Saving…':'Save match progress'}</button></div>
  </form>
}
function BuyerMatchingPanel({item,onCount,onClose}:{item:Intake;onCount:(count:number)=>void;onClose:()=>void}){
  const [data,setData]=useState<MatchData|null>(null),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  const path='/admin/marketplace-intakes/'+encodeURIComponent(item.id)+'/matches';
  useEffect(()=>{let active=true;setLoading(true);setError('');request<MatchData>(path+'?'+new URLSearchParams({q:search})).then(r=>{if(active){setData(r);onCount(r.matches.length)}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[path,search,refresh]);
  async function shortlist(id:string){
    setBusy(id);setError('');
    try{await request(path,'POST',{record_id:id});setRefresh(x=>x+1)}catch(e){setError((e as Error).message)}finally{setBusy('')}
  }
  const linked=new Set(data?.matches.map(m=>m.record_id)||[]);
  return <section className="market-listing-review stack" aria-label="Supplier matching">
    <div className="market-queue-top"><div><h3>Supplier matching &amp; quotation tracking</h3><p className="muted">Shortlist published listings, confirm availability privately and record real progress. Keyword suggestions are not verification, offers or automatic introductions.</p></div><button type="button" className="btn outline" onClick={onClose}>Close matching</button></div>
    {item.requested_listing_id&&<p className="inline-info">Buyer selected: <strong>{item.requested_listing_title||'Selected product'}</strong>.</p>}
    {item.status==='closed'&&<p className="inline-info">This request is closed. Reopen it to shortlist new suppliers.</p>}
    <form className="market-match-search" onSubmit={e=>{e.preventDefault();setSearch(query.trim());setRefresh(x=>x+1)}}><label className="field"><span>Find published listings</span><input value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} placeholder="Product, category, supplier or city"/></label><button type="submit" className="btn outline" disabled={loading}>Search</button><button type="button" className="btn outline" disabled={loading} onClick={()=>{setQuery('');setSearch('');setRefresh(x=>x+1)}}>Suggested</button></form>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <h4>{search?'Search results':'Suggested listings'}</h4>
    {loading?<p className="loading">Loading supplier listings…</p>:data?.candidates.length?<div className="market-match-list">{data.candidates.map(c=><div key={c.id} className="market-match-card market-queue-top"><div><strong>{c.title}</strong><p>{c.organisation} · {c.location} · {c.category}</p><span className="badge neutral">{c.demo?'Test listing':c.verified?'Verified listing':'Unverified listing'}</span>{data.requested_listing_id===c.id&&<span className="badge green">Buyer selected</span>}</div><button type="button" className="btn outline" disabled={!!busy||linked.has(c.id)||item.status==='closed'} onClick={()=>shortlist(c.id)}>{linked.has(c.id)?'Shortlisted':busy===c.id?'Saving…':'Shortlist supplier'}</button></div>)}</div>:<p className="muted">No matching published products. Search another term or wait for real supplier inventory.</p>}
    <h4>Shortlisted suppliers ({data?.matches.length||0})</h4>
    {data?.matches.length?<div className="market-match-list">{data.matches.map(m=><MatchEditor key={m.id} match={m} onSaved={()=>setRefresh(x=>x+1)}/>)}</div>:<p className="muted">No suppliers shortlisted yet.</p>}
    <p className="muted">All notes and contacts are administrator-only. Status changes do not send messages, issue invoices or process payments.</p>
  </section>
}
export function MarketplaceIntakeQueue(){
  const [items,setItems]=useState<Intake[]>([]),[status,setStatus]=useState(''),[intent,setIntent]=useState(''),[offset,setOffset]=useState(0),[next,setNext]=useState<number|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[updating,setUpdating]=useState<string|null>(null),[refresh,setRefresh]=useState(0),[reviewing,setReviewing]=useState<string|null>(null),[matching,setMatching]=useState<string|null>(null),[publication,setPublication]=useState<Publication|null>(null);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');
    request<{items:Intake[];next_offset:number|null}>('/admin/marketplace-intakes?'+new URLSearchParams({intent,status,offset:String(offset)}))
      .then(r=>{if(active){setItems(r.items);setNext(r.next_offset)}})
      .catch(e=>{if(active)setError(e.message)})
      .finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[intent,status,offset,refresh]);
  async function update(id:string,value:IntakeStatus){
    setUpdating(id);setError('');
    try{await request('/admin/marketplace-intakes/'+encodeURIComponent(id),'PATCH',{status:value});setRefresh(x=>x+1)}
    catch(e){setError((e as Error).message)}finally{setUpdating(null)}
  }
  return <section className="market-admin" aria-label="Buyer and seller onboarding queue">
    <div className="section-heading"><div><h2>Buyer &amp; seller requests</h2><p className="muted">Review contact-consented requests. Contact the business privately; confirm products and permission before publication.</p></div><button className="btn outline" onClick={()=>setRefresh(x=>x+1)} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
    <div className="market-queue-filters">
      <label className="field"><span>Request type</span><select value={intent} onChange={e=>{setIntent(e.target.value);setOffset(0)}}><option value="">All requests</option><option value="buy">Buying requirements</option><option value="sell">Seller registrations</option></select></label>
      <label className="field"><span>Status</span><select value={status} onChange={e=>{setStatus(e.target.value);setOffset(0)}}><option value="">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    </div>
    {publication&&<div className="market-success" role="status"><CheckCircle2 size={26}/><div><h3>{publication.status==='published'?'Listing published':'Listing already linked'}</h3><p>{publication.title} {publication.status==='published'?'is available in the marketplace. The seller request is closed.':'has status '+publication.status+'. Manage it in Content & listings.'}</p>{publication.status==='published'&&<Link className="btn outline" href={'/marketplace/?record='+encodeURIComponent(publication.id)} target="_blank">View public listing</Link>}</div></div>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {loading?<p className="loading">Loading requests…</p>:items.length===0?<div className="empty"><Inbox size={30}/><h3>No requests in this view</h3><p>New buyer and seller registrations will appear here.</p></div>:
      <div className="market-queue-list">{items.map(item=><article className="market-queue-card" key={item.id}>
        <div className="market-queue-top"><div><span className={'badge '+(item.intent==='sell'?'blue':'green')}>{item.intent==='sell'?'Seller':'Buyer'}</span><h3>{item.product}</h3><p>{item.name}{item.company?' · '+item.company:''} · {item.city}</p></div><label className="field"><span>Request status</span><select aria-label={'Request status for '+item.product} disabled={updating!==null||!!item.listing_id} value={item.status} onChange={e=>update(item.id,e.target.value as IntakeStatus)}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
        {item.details&&<p className="market-request-details">{item.details}</p>}
        <div className="market-queue-contact"><span>{item.phone||'No phone'}</span><span>{item.email||'No email'}</span></div>
        <small className="muted">Contact consent recorded · {new Date(item.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {item.id.slice(0,8).toUpperCase()}</small>
        {item.intent==='buy'&&<div className="market-queue-publish">{item.requested_listing_id&&<p className="muted">Listing-specific RFQ: {item.requested_listing_title||'Selected product'}</p>}{matching===item.id?<BuyerMatchingPanel key={item.id} item={item} onCount={count=>setItems(rows=>rows.map(r=>r.id===item.id?{...r,match_count:count}:r))} onClose={()=>setMatching(null)}/>:<button className="btn primary" onClick={()=>setMatching(item.id)}>Match suppliers ({item.match_count||0})</button>}</div>}
        {item.intent==='sell'&&<div className="market-queue-publish">
          {item.listing_id?<div className="market-linked-listing"><span className={'badge '+(item.listing_status==='published'?'green':'neutral')}>{item.listing_status==='published'?'Published listing':'Listing linked'}</span><strong>{item.listing_title||'Marketplace listing'}</strong>{item.listing_status==='published'?<Link className="btn outline" href={'/marketplace/?record='+encodeURIComponent(item.listing_id)} target="_blank">View listing</Link>:<span className="muted">Manage under Content &amp; listings ({item.listing_status})</span>}</div>:reviewing===item.id?
            <ListingApproval key={item.id} item={item} onCancel={()=>setReviewing(null)} onPublished={p=>{setPublication(p);setReviewing(null);setRefresh(x=>x+1)}}/>:
            <button className="btn primary" onClick={()=>{setPublication(null);setReviewing(item.id)}}>Review &amp; publish listing</button>}
        </div>}

      </article>)}</div>}
    <div className="market-entry-actions"><button className="btn outline" disabled={loading||offset===0} onClick={()=>setOffset(x=>Math.max(0,x-50))}>Previous</button><button className="btn outline" disabled={loading||next===null} onClick={()=>setOffset(next??offset)}>Next</button></div>
  </section>;
}
