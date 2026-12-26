// Join published records and reference models for display without copying database records.
export function publishedGroup(record,models){
 const mapped=models.find(p=>p.id===record.meta?.reference_id);
 if(mapped)return mapped.group;
 const c=(record.category||'').toLowerCase();
 if(/sodium|na[- ]?ion/.test(c))return 'Sodium-ion batteries';
 if(/fire detection|off.gas|smoke detector|fire safety/.test(c))return 'BESS detection & safety';
 if(/chiller|hvac|cooling|thermal management/.test(c))return 'BESS cooling';
 if(/transformer|switchgear|ring main/.test(c))return 'Transformers & switchgear';
 if(/dc fuse|dc contactor|battery connector|busbar/.test(c))return 'BESS electrical accessories';
 if(/industrial pcs|power conversion system/.test(c))return 'Industrial PCS';
 if(/industrial bms|high.voltage bms/.test(c))return 'Industrial BMS';
 if(/site control|industrial ems|scada/.test(c))return 'EMS & site control';
 if(/\b(ev|electric vehicle)\b/.test(c))return 'EV battery packs';
 if(/bess|battery rack|stationary storage/.test(c))return 'BESS & stationary storage';
 if(/bms|ems|pcs|charger|inverter|fire suppression|thermal management/.test(c))return 'BMS, EMS & power components';
 if(/cell/.test(c))return 'Battery cells';
 if(/battery|batteries|ups|lithium|lfp/.test(c))return 'Lithium UPS & battery packs';
 return 'Other products & services';
}
export function mergeCatalogue(models,published,referenceModels,group='',sort='relevance'){
 const entries=[
  ...published.filter(r=>r.kind==='marketplace'&&r.status==='published').map(r=>({kind:'published',id:r.id,title:r.title,group:publishedGroup(r,referenceModels),date:r.updated_at||'',product:r})),
  ...models.map(p=>({kind:'source',id:p.id,title:p.title,group:p.group,date:p.priceCheckedOn,product:p}))
 ].filter(p=>!group||p.group===group);
 if(sort==='title')entries.sort((a,b)=>a.title.localeCompare(b.title));
 if(sort==='newest')entries.sort((a,b)=>b.date.localeCompare(a.date));
 return entries;
}
