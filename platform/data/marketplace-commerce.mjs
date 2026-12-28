// Pure buyer-side calculation and enquiry helpers; no lender or delivery integration implied.
export const validIndianPin = value => typeof value === 'string' && /^[1-9][0-9]{5}$/.test(value.trim());
export function estimateMonthlyPayment(price, downPayment, annualPercent, months){
 if (![price,downPayment,annualPercent,months].every(Number.isFinite)||price<=0||price>1e10||downPayment<0||downPayment>price||annualPercent<0||annualPercent>60||!Number.isInteger(months)||months<1||months>120)return null;
 const principal=price-downPayment,r=annualPercent/1200;
 const monthly=principal===0?0:r===0?principal/months:principal*r/(-Math.expm1(-months*Math.log1p(r)));
 return {monthly,interest:Math.max(0,monthly*months-principal),total:monthly*months+downPayment,principal};
}
export function buyerEnquiryUrl(id,title,kind,pin='',finance=false){
 const q=new URLSearchParams({intent:'buy',[kind==='published'?'listing':'reference']:id,product:title});
 if(validIndianPin(pin))q.set('pin',pin.trim());
 if(finance)q.set('finance','1');
 return '/marketplace/?'+q.toString()+'#marketplace-onboarding';
}
export function enquiryPreferences(query){
 const params=new URLSearchParams(query);
 return {delivery:validIndianPin(params.get('pin'))?'PIN '+params.get('pin').trim():'',finance:params.get('finance')==='1'?'Please confirm financing / EMI eligibility, tenure, annual interest, down payment and all fees.':''};
}
export function toggleComparison(selected, entry, limit=3){
 if(selected.some(x=>x.id===entry.id))return selected.filter(x=>x.id!==entry.id);
 return selected.length>=limit?selected:[...selected,entry];
}
// Normalize only equivalent labels; retain original values, units and qualifiers.
export function comparisonLabel(label){
 const key=label.trim().toLowerCase();
 if(['listed voltage','nominal voltage'].includes(key))return 'Nominal / listed voltage';
 if(['listed capacity','rated capacity','nominal capacity','capacity'].includes(key))return 'Rated / listed capacity';
 if(['battery chemistry','chemistry','cell chemistry'].includes(key))return 'Chemistry';
 if(['warranty','listed warranty','manufacturer warranty'].includes(key))return 'Warranty (source-listed)';
 return label.trim();
}
