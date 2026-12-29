// Source-reference registry: identity is the catalogue brand, not a verified legal entity.
export function buildSupplierDirectory(products, replaced = []) {
 const withdrawn = new Set(replaced);
 const brands = new Map();
 for (const p of products) {
  if (!p.active || withdrawn.has(p.id) || !p.brand || !p.sourceUrl?.startsWith('https://')) continue;
  const key = p.brand.normalize('NFKC').trim().toLowerCase();
  if (!brands.has(key)) brands.set(key,{key,brand:p.brand,relationship:'reference-only',groups:new Set(),products:[]});
  const entry=brands.get(key);
  entry.groups.add(p.group);
  entry.products.push({id:p.id,title:p.title,model:p.model,group:p.group,category:p.category,sourceName:p.sourceName,sourceUrl:p.sourceUrl,sourceKind:p.sourceKind||'Retailer or distributor product reference',reviewedOn:p.priceCheckedOn});
 }
 return [...brands.values()].map(b=>({...b,groups:[...b.groups].sort(),products:b.products.sort((a,c)=>a.title.localeCompare(c.title))})).sort((a,b)=>a.brand.localeCompare(b.brand));
}
export function referenceProductPath(id) { return '/marketplace/product/'+encodeURIComponent(id)+'/'; }
